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

function buildVersionManifestJson(version: string): string {
  return JSON.stringify(
    {
      version,
      tag: `v${version}`,
      apkUrl:
        'https://github.com/Aduvjp2k3/studio-music/releases/latest/download/YOUR-MUSIC-Android.apk',
      releaseUrl: `https://github.com/Aduvjp2k3/studio-music/releases/tag/v${version}`,
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

function emitVersionManifestPlugin(version: string): Plugin {
  const serveManifest = (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    next: () => void,
  ) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/version.json') {
      const body = buildVersionManifestJson(version);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(body);
      return;
    }
    next();
  };

  return {
    name: 'emit-version-manifest',
    configureServer(server) {
      server.middlewares.use(serveManifest);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveManifest);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: buildVersionManifestJson(version),
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    optionalCompanionApiProxy(),
    emitVersionManifestPlugin(appVersion),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
});
