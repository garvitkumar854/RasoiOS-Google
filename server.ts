import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createApiRouter } from './apps/api/src/router';
import { store } from './apps/api/src/store';
import { checkSupabaseHealth, getSupabaseConfig } from './apps/api/src/supabase';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // Mount modular multi-tenant SaaS API
  app.use('/api', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback for direct browser navigation or clients with non-standard Accept headers
    app.get('*', async (req, res, next) => {
      if (
        req.originalUrl.startsWith('/api') ||
        req.originalUrl.startsWith('/@') ||
        req.originalUrl.startsWith('/src/') ||
        req.originalUrl.startsWith('/node_modules/')
      ) {
        return next();
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('*', (_req, res) => {
      res.status(500).send('Production build missing. Run "npm run build" first or run "npm run dev".');
    });
  }

  let storageSummary = 'Local file (data/rasoios-dev-store.json) - add Supabase keys in .env to use the cloud database';
  try {
    await store.ensureLoaded();
  } catch {
    // reported below via the health check
  }
  const sbConfig = getSupabaseConfig();
  if (sbConfig.isConfigured) {
    const sbHealth = await checkSupabaseHealth();
    if (sbHealth.setupPending) {
      storageSummary = 'Supabase connected, BUT setup is missing -> run database/supabase_setup.sql in the Supabase SQL Editor';
    } else if (sbHealth.reachable) {
      storageSummary = 'Supabase connected (database + backup storage OK)';
    } else {
      storageSummary = `Supabase ERROR: ${sbHealth.error || 'unable to reach Supabase'}`;
    }
  }
  const demoEnabled = store.getState().users.some((u) => u.normalizedEmail === 'owner@spicecourtyard.in');
  const superAdminReady = Boolean(process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSCODE);

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log('');
    console.log('============================================================');
    console.log('RasoiOS Server Ready');
    console.log(`Local App:      http://localhost:${port}`);
    console.log(`Health Check:   http://localhost:${port}/api/health`);
    console.log(`Environment:    ${isProd ? 'production' : 'development'}`);
    console.log(`Storage:        ${storageSummary}`);
    console.log(`Super Admin:    ${superAdminReady ? 'configured (/admin)' : 'NOT configured - set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSCODE in .env'}`);
    console.log(`Demo Accounts:  ${demoEnabled ? 'Enabled (owner@spicecourtyard.in / DemoPass@2026)' : 'Disabled'}`);
    console.log('============================================================');
    console.log('');
  });
}

startServer().catch((err) => {
  console.error('Failed to start RasoiOS server:', err);
  process.exit(1);
});
