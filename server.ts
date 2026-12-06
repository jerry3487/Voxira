/**
 * Local development / self-hosted server: serves the React app (Vite in dev,
 * dist/ in production) and the Hono API at /api. On Vercel this file is not
 * used — the frontend is static and the API runs as api/index.ts.
 */
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import { installDnsFallback } from './server/devDns.js';

installDnsFallback();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function createServer() {
  const { default: api } = await import('./server/app.js');
  const apiListener = getRequestListener(api.fetch);
  const app = express();

  // Hand every /api request to Hono before any body parsing touches it.
  app.use((req, res, next) => (req.url.startsWith('/api') ? apiListener(req, res) : next()));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(PORT, '0.0.0.0', () => console.log(`VOXIRA running at http://localhost:${PORT}`));
}

createServer().catch((err) => {
  console.error('Failed to start VOXIRA server:', err);
  process.exit(1);
});
