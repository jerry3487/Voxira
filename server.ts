import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const PYTHON_PORT = 8000;
const isProd = process.env.NODE_ENV === 'production';

let pythonProc: ChildProcess | null = null;

function resolvePythonBin(): string {
  const venvPython = path.resolve(__dirname, '.venv/bin/python');
  if (fs.existsSync(venvPython)) {
    return venvPython;
  }
  return 'python3';
}

function startPythonBackend() {
  const pythonBin = resolvePythonBin();
  pythonProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', String(PYTHON_PORT)],
    {
      cwd: __dirname,
      stdio: 'inherit',
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    }
  );

  pythonProc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`Python FastAPI backend exited with code ${code}`);
    }
  });
}

function cleanup() {
  if (pythonProc && !pythonProc.killed) {
    pythonProc.kill('SIGTERM');
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

async function waitForBackend(maxWaitMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const ok = await new Promise<boolean>((resolve) => {
      const req = http.get(`http://127.0.0.1:${PYTHON_PORT}/api/health`, (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(500, () => {
        req.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function createServer() {
  startPythonBackend();
  await waitForBackend();

  const app = express();

  // Reverse-proxy all /api/* requests directly to the local Python FastAPI server
  app.use('/api', (req, res) => {
    const targetPath = req.originalUrl;
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: PYTHON_PORT,
        path: targetPath,
        method: req.method,
        headers: {
          ...req.headers,
          host: `127.0.0.1:${PYTHON_PORT}`,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      }
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(503).json({
          detail: 'Local Python TTS backend is unavailable. Ensure FastAPI is running.',
          error: err.message,
        });
      }
    });

    req.pipe(proxyReq, { end: true });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VOXIRA running at http://localhost:${PORT} (FastAPI backend on :${PYTHON_PORT})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VOXIRA server:', err);
  cleanup();
  process.exit(1);
});
