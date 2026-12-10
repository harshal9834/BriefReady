import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getServerConfig, validateStartupEnv } from './src/config/env.ts';
import { apiRouter } from './src/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  validateStartupEnv();
  const { port: PORT, isProduction: isProd } = getServerConfig();
  const app = express();

  // Enforce strict JSON body size limit and basic security headers
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Scoped CORS exclusively for unpacked/installed Chrome Extension Side Panel requests
  // using explicit Bearer token auth (never wildcard '*' and never cookie credentials)
  const CHROME_EXT_ORIGIN_PATTERN = /^chrome-extension:\/\/[a-z]{32}$/;
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && CHROME_EXT_ORIGIN_PATTERN.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS'
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, Accept'
      );
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use('/api', apiRouter);

  // Return JSON 404 for unknown API paths rather than HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Express error handler — never expose raw stack traces
  app.use(
    (
      err: Error & { type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err.type === 'entity.too.large') {
        return res
          .status(413)
          .json({ error: 'Request payload is too large. Keep inputs under 256 KB.' });
      }
      if (err instanceof SyntaxError && 'body' in err) {
        return res.status(400).json({ error: 'Malformed JSON request body.' });
      }
      console.error('Unhandled server error:', err);
      return res
        .status(500)
        .json({ error: 'An internal server error occurred. Please try again.' });
    }
  );

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err);
  process.exit(1);
});
