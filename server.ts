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

  await store.ensureLoaded();
  const sbConfig = getSupabaseConfig();
  const sbHealth = await checkSupabaseHealth();
  const demoEnabled = store
    .getState()
    .users.some((u) => u.normalizedEmail === 'owner@spicecourtyard.in');

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    let storageSummary = 'Local JSON store (data/rasoios-dev-store.json)';
    if (sbConfig.mode === 'supabase') {
      if (sbHealth.setupPending) {
        storageSummary = 'Supabase connected, BUT tables missing -> Run database/supabase_setup.sql in Supabase SQL Editor!';
      } else if (sbHealth.reachable) {
        storageSummary = 'Supabase PostgreSQL connected (rasoios_app_state OK)';
      } else {
        storageSummary = `Supabase error: ${sbHealth.error || 'Unable to reach Supabase'}`;
      }
    } else if (sbConfig.isConfigured && !sbConfig.hasAdminAccess) {
      storageSummary = 'Local JSON store (add SUPABASE_SERVICE_ROLE_KEY in .env to enable Supabase writes)';
    }

    console.log('');
    console.log('============================================================');
    console.log('RasoiOS Server Ready');
    console.log(`Local App:      http://localhost:${port}`);
    console.log(`Health Check:   http://localhost:${port}/api/health`);
    console.log(`Sign In:        http://localhost:${port}/login`);
    console.log(`Register:       http://localhost:${port}/register`);
    console.log(`Super Admin:    http://localhost:${port}/admin`);
    console.log(`Environment:    ${isProd ? 'production' : 'development'}`);
    console.log(`Storage:        ${storageSummary}`);
    console.log(`Demo Accounts:  ${demoEnabled ? 'Enabled (owner@spicecourtyard.in / DemoPass@2026)' : 'Disabled (clean production)'}`);
    console.log('============================================================');
    console.log('');
  });
}

startServer().catch((err) => {
  console.error('Failed to start RasoiOS server:', err);
  process.exit(1);
});
