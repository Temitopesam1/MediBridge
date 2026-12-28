import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { guardOrigin, loadUser } from './auth.js';
import { errorHandler, notFound } from './http.js';
import { accounts } from './routes/accounts.js';
import { directory } from './routes/directory.js';
import { reviewing } from './routes/reviewing.js';
import { appointments } from './routes/appointments.js';
import { conversations } from './routes/conversations.js';
import { medications } from './routes/medications.js';
import { articles } from './routes/articles.js';

const clientDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');

export function createApp({ loginLimit = 20 } = {}) {
  const app = express();
  app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        upgradeInsecureRequests: null,
      },
    },
  }));

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(guardOrigin);
  api.use(['/auth', '/me/password'], rateLimit({
    windowMs: 15 * 60 * 1000, limit: loginLimit, standardHeaders: true, legacyHeaders: false,
    skip: (req) => req.path === '/logout',
    message: { error: 'Too many tries. Please wait 15 minutes and try again.' },
  }));
  api.use(express.json({ limit: '200kb', type: 'application/json' }));
  api.use(loadUser);
  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use(accounts, directory, reviewing, appointments, conversations, medications, articles);
  api.use(() => { throw notFound('page'); });
  app.use('/api', api);

  if (existsSync(clientDir)) {
    app.use('/assets', express.static(path.join(clientDir, 'assets'), { immutable: true, maxAge: '1y' }), (req, res) => res.sendStatus(404));
    app.use(express.static(clientDir, { index: false }));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(clientDir, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
