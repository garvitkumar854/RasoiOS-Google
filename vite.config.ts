import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Opens the connection to Supabase while the app's JavaScript is still downloading. */
function preconnect(url: string): Plugin {
  return {
    name: 'preconnect',
    transformIndexHtml: () => (url ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(url).origin, crossorigin: '' }, injectTo: 'head' }] : []),
  };
}

/** Runs the same server code as Vercel under /api while developing. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(vite) {
      vite.middlewares.use('/api', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const { handle } = (await vite.ssrLoadModule('/server/app.ts')) as typeof import('./server/app.js');
        const response = await handle(
          new Request(`http://localhost${req.originalUrl}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
          })
        );
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  for (const [key, value] of Object.entries(env)) process.env[key] ??= value;
  // Only these two public values reach the browser. Names set by the Vercel-Supabase integration also work.
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  if (key.startsWith('sb_secret_')) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY contains the SECRET key. Use the publishable key.');
  return {
    plugins: [react(), tailwindcss(), devApi(), preconnect(url)],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key),
    },
    server: { port: 3000 },
    build: {
      rolldownOptions: {
        output: {
          // Libraries change rarely, so browsers keep them cached across our deploys.
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
              { name: 'supabase', test: /node_modules[\\/](@supabase|iceberg-js|tslib)[\\/]/ },
              { name: 'vendor', test: /node_modules[\\/](@tanstack|@radix-ui|@floating-ui|sonner|tailwind-merge|clsx|react-remove-scroll|react-style-singleton|use-callback-ref|use-sidecar|aria-hidden|get-nonce|detect-node-es)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
