import fs from 'node:fs';
import http from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

function createApiMiddleware() {
  return (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => {
    const reqUrl = req.url || '';
    if (!reqUrl.startsWith('/api')) {
      next();
      return;
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: 3001,
        path: reqUrl,
        method: req.method,
        headers: {
          ...req.headers,
          host: '127.0.0.1:3001',
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      },
    );

    proxyReq.on('error', () => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (reqUrl.split('?')[0] === '/api/health') {
        const body = JSON.stringify({
          ok: false,
          offline: true,
          capabilities: { ytDlp: false, ffmpeg: false, directAudio: true },
          ytDlpVersion: null,
          trackCount: 0,
        });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(body),
          'Cache-Control': 'no-store',
        });
        res.end(body);
        return;
      }

      const body = JSON.stringify({
        ok: false,
        offline: true,
        error: 'Companion MP3 backend is offline (Browser Vault mode active).',
      });
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
      });
      res.end(body);
    });

    req.pipe(proxyReq, { end: true });
  };
}

function optionalCompanionApiProxy(): Plugin {
  return {
    name: 'optional-companion-api-proxy',
    configureServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
  };
}

const appVersion = String(process.env.APP_VERSION || pkg.version || '1.0.0')
  .trim()
  .replace(/^v/i, '');

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [react(), tailwindcss(), optionalCompanionApiProxy()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
