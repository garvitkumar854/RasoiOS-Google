import express, { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { contactSupportSchema } from '../../../packages/shared/src/schemas.js';
import { BillingCycle, RestaurantStatus, StaffRole } from '../../../packages/shared/src/types.js';
import { generateId } from './crypto.js';
import { AuthContext, DomainError, domainService } from './domainService.js';
import { realtimeBus } from './realtime.js';
import { store } from './store.js';
import { checkSupabaseHealth, getSupabaseConfig, isServerless } from './supabase.js';

const SESSION_COOKIE_NAME = 'rasoios_session';

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const map: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

function extractToken(req: Request, allowQueryToken = false): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  if (allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 86400}`,
    isSecure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isSecure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifyMutationCsrf(req: Request): void {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return;
  if (req.headers.authorization?.startsWith('Bearer ')) return;
  const cookies = parseCookies(req.headers.cookie);
  if (!cookies[SESSION_COOKIE_NAME]) return;
  const xrw = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (xrw === 'RasoiOS-Client') return;
  if (origin && host && origin.includes(host)) return;
  throw new DomainError('CSRF verification failed on cookie-authenticated request.', 403, 'CSRF_ERROR');
}

function withAuth(handler: (req: Request, res: Response, ctx: AuthContext) => Promise<void> | void) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      verifyMutationCsrf(req);
      const allowQueryToken = req.path === '/tenant/kds/stream';
      const token = extractToken(req, allowQueryToken);
      const ctx = domainService.authenticateToken(token);
      await handler(req, res, ctx);
    } catch (err) {
      next(err);
    }
  };
}

function wrap(handler: (req: Request, res: Response) => Promise<void> | void) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await handler(req, res);
    } catch (err) {
      next(err);
    }
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Request pipeline (every /api request):
  //   1. wait for our turn      - one request at a time per server instance, so an in-flight
  //                               change can never be overwritten by a state reload
  //   2. ensureLoaded()         - state is refreshed from storage if another instance saved
  //   3. handler runs           - domain code changes state and calls save()
  //   4. flush() before sending - ONE compare-and-swap write; the client only gets a
  //                               success response after the data is really stored
  let turn: Promise<void> = Promise.resolve();
  router.use((req, res, next) => {
    const previous = turn;
    let release!: () => void;
    turn = new Promise<void>((resolve) => (release = resolve));
    let released = false;
    const done = () => {
      if (released) return;
      released = true;
      clearTimeout(safety);
      release();
    };
    const safety = setTimeout(done, 25_000); // never block the instance forever
    safety.unref?.();
    res.locals.releaseTurn = done;
    res.on('close', done);

    previous
      .then(async () => {
        await store.ensureLoaded();
        if (
          isServerless() &&
          !getSupabaseConfig().isConfigured &&
          !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
        ) {
          next(new DomainError(
            'Persistent storage is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) in Vercel, then redeploy.',
            503,
            'PERSISTENT_STORAGE_REQUIRED'
          ));
          return;
        }
        const originalSend = res.send.bind(res);
        res.send = ((body?: unknown) => {
          if (!store.isDirty()) {
            // A failed mutation may have changed memory without saving: drop it.
            if (res.statusCode >= 400 && req.method !== 'GET') store.invalidate();
            return originalSend(body);
          }
          store
            .flush()
            .then(() => originalSend(body))
            .catch((err) => next(err));
          return res;
        }) as typeof res.send;
        next();
      })
      .catch(next);
  });

  // ==================== PUBLIC ROUTES ====================
  router.get(
    '/health',
    wrap(async (_req, res) => {
      const sbConfig = getSupabaseConfig();
      const sbHealth = await checkSupabaseHealth();
      const state = store.getState();
      res.json({
        ok: true,
        storage: store.getBackendName(),
        supabaseConfigured: sbConfig.isConfigured,
        databaseReachable: sbConfig.isConfigured ? sbHealth.reachable : null,
        setupPending: sbHealth.setupPending,
        syncError: sbHealth.error || store.getLastSyncError(),
        demoAccountsEnabled: state.users.some((u) => u.normalizedEmail === 'owner@spicecourtyard.in'),
        superAdminConfigured: Boolean(process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSCODE),
      });
    })
  );

  router.get('/public/plans', (_req, res) => {
    const state = store.getState();
    const demoAccountsEnabled = state.users.some((u) => u.normalizedEmail === 'owner@spicecourtyard.in');
    res.json({
      plans: state.plans.filter((p) => p.isActive),
      demoAccountsEnabled,
      platformSettings: {
        defaultTrialDays: state.platformSettings.defaultTrialDays,
        allowFreePlan: state.platformSettings.allowFreePlan,
      },
    });
  });

  router.post(
    '/public/contact',
    wrap((req, res) => {
      const data = contactSupportSchema.parse(req.body);
      const item = {
        id: generateId(),
        restaurantId: null,
        ...data,
        status: 'OPEN' as const,
        createdAt: new Date().toISOString(),
      };
      store.getState().supportRequests.unshift(item);
      store.save();
      res.status(201).json({ received: true, id: item.id });
    })
  );

  // ==================== PUBLIC CUSTOMER QR ORDERING ====================
  router.get(
    '/public/r/:slug/table/:token',
    wrap((req, res) => {
      res.json(domainService.resolvePublicQrTable(String(req.params.slug), String(req.params.token)));
    })
  );

  router.post(
    '/public/r/:slug/table/:token/orders',
    wrap((req, res) => {
      const result = domainService.createPublicQrOrder(String(req.params.slug), String(req.params.token), req.body);
      res.status(result.deduplicated ? 200 : 201).json(result);
    })
  );

  router.get(
    '/public/r/:slug/orders/:orderId',
    wrap((req, res) => {
      const token = String(req.query.token || '');
      res.json(domainService.getPublicOrderStatus(String(req.params.slug), String(req.params.orderId), token));
    })
  );

  router.post(
    '/public/r/:slug/orders/:orderId/upi-submitted',
    wrap((req, res) => {
      const token = String(req.body?.token || req.query.token || '');
      res.json(domainService.customerMarkUpiSubmitted(String(req.params.slug), String(req.params.orderId), token));
    })
  );

  // ==================== AUTH & ONBOARDING ====================
  router.post(
    '/auth/register',
    wrap((req, res) => {
      const out = domainService.register(req.body);
      setSessionCookie(req, res, out.sessionToken);
      res.status(201).json(out);
    })
  );

  router.post(
    '/auth/verify-email',
    wrap((req, res) => {
      res.json(domainService.verifyEmail(String(req.body?.token || '')));
    })
  );

  router.post(
    '/auth/resend-verification',
    wrap((req, res) => {
      res.json(domainService.resendVerification(String(req.body?.email || '')));
    })
  );

  router.post(
    '/auth/login',
    wrap((req, res) => {
      const out = domainService.login(req.body);
      setSessionCookie(req, res, out.sessionToken);
      res.json(out);
    })
  );

  router.post(
    '/auth/forgot-password',
    wrap((req, res) => {
      res.json(domainService.forgotPassword(String(req.body?.email || '')));
    })
  );

  router.post(
    '/auth/reset-password',
    wrap((req, res) => {
      res.json(domainService.resetPassword(String(req.body?.token || ''), String(req.body?.newPassword || '')));
    })
  );

  router.post(
    '/auth/logout',
    withAuth((req, res, ctx) => {
      domainService.logout(ctx.tokenHash);
      clearSessionCookie(req, res);
      res.json({ loggedOut: true });
    })
  );

  router.get(
    '/auth/me',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getMe(ctx.user, ctx.activeRestaurantId));
    })
  );

  router.post(
    '/auth/switch-workspace',
    withAuth((req, res, ctx) => {
      res.json(domainService.switchWorkspace(ctx, String(req.body?.restaurantId || '')));
    })
  );

  router.post(
    '/onboarding/restaurant',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.onboardRestaurant(ctx, req.body));
    })
  );

  // ==================== TENANT WORKSPACE ====================
  router.get(
    '/tenant/dashboard',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getDashboard(ctx));
    })
  );

  router.get(
    '/tenant/settings',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getSettings(ctx));
    })
  );

  router.patch(
    '/tenant/settings',
    withAuth((req, res, ctx) => {
      res.json(domainService.updateSettings(ctx, req.body));
    })
  );

  router.get(
    '/tenant/menu',
    withAuth((_req, res, ctx) => {
      res.json(domainService.listMenu(ctx));
    })
  );

  router.post(
    '/tenant/categories',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createCategory(ctx, req.body));
    })
  );

  router.patch(
    '/tenant/categories/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.updateCategory(ctx, String(req.params.id), req.body));
    })
  );

  router.delete(
    '/tenant/categories/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.deleteCategory(ctx, String(req.params.id)));
    })
  );

  router.post(
    '/tenant/menu-items',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createMenuItem(ctx, req.body));
    })
  );

  router.patch(
    '/tenant/menu-items/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.updateMenuItem(ctx, String(req.params.id), req.body));
    })
  );

  router.delete(
    '/tenant/menu-items/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.deleteMenuItem(ctx, String(req.params.id)));
    })
  );

  router.get(
    '/tenant/tables',
    withAuth(async (req, res, ctx) => {
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
      const baseUrl = `${proto}://${host}`;
      res.json(await domainService.listTablesAndQr(ctx, baseUrl));
    })
  );

  router.post(
    '/tenant/dining-areas',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createDiningArea(ctx, req.body));
    })
  );

  router.post(
    '/tenant/tables',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createTable(ctx, req.body));
    })
  );

  router.post(
    '/tenant/tables/:id/regenerate-qr',
    withAuth((req, res, ctx) => {
      res.json(domainService.regenerateTableQr(ctx, String(req.params.id)));
    })
  );

  router.post(
    '/tenant/tables/:id/revoke-qr',
    withAuth((req, res, ctx) => {
      res.json(domainService.revokeTableQr(ctx, String(req.params.id)));
    })
  );

  router.delete(
    '/tenant/tables/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.deleteTable(ctx, String(req.params.id)));
    })
  );

  router.get(
    '/tenant/orders',
    withAuth((req, res, ctx) => {
      res.json({ orders: domainService.listOrders(ctx, req.query.status ? String(req.query.status) : undefined) });
    })
  );

  router.post(
    '/tenant/orders',
    withAuth((req, res, ctx) => {
      const out = domainService.createWaiterOrder(ctx, req.body);
      res.status(out.deduplicated ? 200 : 201).json(out);
    })
  );

  router.patch(
    '/tenant/orders/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.editDraftOrder(ctx, String(req.params.id), req.body));
    })
  );

  router.patch(
    '/tenant/orders/:id/status',
    withAuth((req, res, ctx) => {
      res.json(domainService.updateOrderStatus(ctx, String(req.params.id), req.body));
    })
  );

  router.get(
    '/tenant/kds/stream',
    withAuth((req, res, ctx) => {
      const { restaurantId } = domainService.requireTenant(ctx, 'orders:read');
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      res.write(`data: ${JSON.stringify({ type: isServerless() ? 'POLL_FALLBACK' : 'CONNECTED', restaurantId })}\n\n`);
      res.locals.releaseTurn?.(); // a long-lived stream must not block other requests

      if (isServerless()) {
        res.end();
        return;
      }

      const unsub = realtimeBus.subscribeTenant(restaurantId, (evt) => {
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
      });
      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        unsub();
      });
    })
  );

  router.get(
    '/tenant/billing',
    withAuth((_req, res, ctx) => {
      res.json(domainService.listBillsAndPayments(ctx));
    })
  );

  router.post(
    '/tenant/bills',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.generateBill(ctx, req.body));
    })
  );

  router.post(
    '/tenant/payments',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.recordPayment(ctx, req.body));
    })
  );

  router.get(
    '/tenant/offers',
    withAuth((_req, res, ctx) => {
      res.json({ offers: domainService.listOffers(ctx) });
    })
  );

  router.post(
    '/tenant/offers',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createOffer(ctx, req.body));
    })
  );

  router.patch(
    '/tenant/offers/:id',
    withAuth((req, res, ctx) => {
      res.json(domainService.toggleOffer(ctx, String(req.params.id), Boolean(req.body?.isActive)));
    })
  );

  router.get(
    '/tenant/customers',
    withAuth((_req, res, ctx) => {
      res.json({ customers: domainService.listCustomers(ctx) });
    })
  );

  router.get(
    '/tenant/staff',
    withAuth((_req, res, ctx) => {
      res.json({ staff: domainService.listStaff(ctx) });
    })
  );

  router.post(
    '/tenant/staff',
    withAuth((req, res, ctx) => {
      res.status(201).json(domainService.createStaff(ctx, req.body));
    })
  );

  router.patch(
    '/tenant/staff/:id',
    withAuth((req, res, ctx) => {
      res.json(
        domainService.updateStaffMembership(ctx, String(req.params.id), {
          role: req.body?.role as StaffRole | undefined,
          isActive: req.body?.isActive,
        })
      );
    })
  );

  router.get(
    '/tenant/reports/summary',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getReports(ctx));
    })
  );

  router.get(
    '/tenant/reports/export.csv',
    withAuth((_req, res, ctx) => {
      const csv = domainService.exportReportsCsv(ctx);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="rasoios-report.csv"');
      res.send(csv);
    })
  );

  router.get(
    '/tenant/backups',
    withAuth((_req, res, ctx) => {
      res.json(domainService.listBackups(ctx));
    })
  );

  router.post(
    '/tenant/backups',
    withAuth(async (_req, res, ctx) => {
      res.status(201).json(await domainService.createBackup(ctx));
    })
  );

  router.get(
    '/tenant/backups/:id/download',
    withAuth(async (req, res, ctx) => {
      const { filename, buffer } = await domainService.downloadBackup(ctx, String(req.params.id));
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    })
  );

  router.post(
    '/tenant/backups/preview',
    withAuth(async (req, res, ctx) => {
      res.json(await domainService.previewRestore(ctx, String(req.body?.zipBase64 || '')));
    })
  );

  router.post(
    '/tenant/backups/restore',
    withAuth(async (req, res, ctx) => {
      res.json(await domainService.executeRestore(ctx, String(req.body?.zipBase64 || '')));
    })
  );

  router.get(
    '/tenant/subscription',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getTenantSubscription(ctx));
    })
  );

  router.post(
    '/tenant/subscription/change',
    withAuth((req, res, ctx) => {
      res.json(
        domainService.requestPlanChange(
          ctx,
          String(req.body?.planId || ''),
          (req.body?.billingCycle as BillingCycle) || BillingCycle.MONTHLY
        )
      );
    })
  );

  // ==================== SUPER ADMIN CONTROL PLANE ====================
  router.get('/admin/claim-status', (_req, res) => {
    res.json(domainService.getSuperAdminClaimStatus());
  });

  router.post(
    '/admin/auth',
    wrap((req, res) => {
      const out = domainService.claimOrLoginSuperAdmin(
        String(req.body?.email || ''),
        String(req.body?.passcode || '')
      );
      setSessionCookie(req, res, out.sessionToken);
      res.json(out);
    })
  );

  router.get(
    '/admin/overview',
    withAuth((_req, res, ctx) => {
      res.json(domainService.getSuperAdminOverview(ctx));
    })
  );

  router.patch(
    '/admin/restaurants/:id/status',
    withAuth((req, res, ctx) => {
      res.json(
        domainService.adminUpdateRestaurantStatus(
          ctx,
          String(req.params.id),
          req.body?.status as RestaurantStatus,
          String(req.body?.reason || '')
        )
      );
    })
  );

  router.post(
    '/admin/restaurants/:id/extend-trial',
    withAuth((req, res, ctx) => {
      res.json(domainService.adminExtendTrial(ctx, String(req.params.id), Number(req.body?.extraDays || 7)));
    })
  );

  router.post(
    '/admin/restaurants/:id/activate-subscription',
    withAuth((req, res, ctx) => {
      res.json(
        domainService.adminManualActivateSubscription(
          ctx,
          String(req.params.id),
          String(req.body?.planId || ''),
          (req.body?.billingCycle as BillingCycle) || BillingCycle.MONTHLY,
          String(req.body?.amountInr || '0.00'),
          String(req.body?.reference || 'MANUAL-BANK-TRANSFER')
        )
      );
    })
  );

  router.post(
    '/admin/restaurants/:id/notify',
    withAuth((req, res, ctx) => {
      res.status(201).json(
        domainService.adminSendNotification(
          ctx,
          String(req.params.id),
          String(req.body?.title || ''),
          String(req.body?.message || ''),
          req.body?.category || 'INACTIVITY'
        )
      );
    })
  );

  router.delete(
    '/admin/restaurants/:id',
    withAuth((req, res, ctx) => {
      res.json(
        domainService.adminControlledDeleteRestaurant(
          ctx,
          String(req.params.id),
          String(req.body?.confirmSlug || '')
        )
      );
    })
  );

  router.post(
    '/admin/plans',
    withAuth((req, res, ctx) => {
      res.json(domainService.adminSavePlan(ctx, req.body));
    })
  );

  router.patch(
    '/admin/support/:id',
    withAuth((req, res, ctx) => {
      domainService.requireSuperAdmin(ctx);
      const sr = store.getState().supportRequests.find((s) => s.id === req.params.id);
      if (!sr) throw new DomainError('Support request not found.', 404);
      sr.status = req.body?.status || 'RESOLVED';
      store.save();
      res.json(sr);
    })
  );

  router.patch(
    '/admin/settings',
    withAuth((req, res, ctx) => {
      domainService.requireSuperAdmin(ctx);
      const settings = store.getState().platformSettings;
      if (req.body?.defaultTrialDays !== undefined) settings.defaultTrialDays = Number(req.body.defaultTrialDays);
      if (req.body?.inactivityReminderDays !== undefined) settings.inactivityReminderDays = Number(req.body.inactivityReminderDays);
      if (req.body?.allowFreePlan !== undefined) settings.allowFreePlan = Boolean(req.body.allowFreePlan);
      if (req.body?.supportEmail !== undefined) settings.supportEmail = String(req.body.supportEmail);
      store.save();
      res.json(settings);
    })
  );

  // Clean JSON 404 for unmatched /api/* endpoints
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  // Error handler — never leak internal stack traces or DB internals
  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }
    const known = err as { statusCode?: number; code?: string };
    const status = known?.statusCode || 500;
    if (status >= 500 && err instanceof Error) {
      console.error(`[RasoiOS API] ${req.method} ${req.path} -> ${status}: ${err.message}`);
    }
    if (known?.code === 'CONCURRENT_UPDATE' && err instanceof Error) {
      res.status(409).json({ error: err.message, code: 'CONCURRENT_UPDATE' });
      return;
    }
    if (known?.code === 'STORAGE_UNAVAILABLE') {
      res.status(503).json({ error: 'Database is temporarily unavailable. Please try again.', code: 'STORAGE_UNAVAILABLE' });
      return;
    }
    const msg = status < 500 && err instanceof Error ? err.message : 'An unexpected server error occurred.';
    res.status(status).json({ error: msg, code: 'SERVER_ERROR' });
  });

  return router;
}
