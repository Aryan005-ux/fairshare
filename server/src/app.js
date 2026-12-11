import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { requireOriginSecret } from './middleware/originCheck.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express app without starting it.
 * Keeping app creation separate from `listen()` lets Supertest call the app directly in tests.
 */
export function createApp() {
  const app = express();

  // Proxies in front of the app (Render's load balancer, possibly Vercel) add hops to
  // X-Forwarded-For. Trusting exactly that many makes req.ip the visitor's real address.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  // One line per request: coloured in development, plain in production (method, path, status,
  // size, time; no IPs, cookies or bodies). Off in tests to keep their output readable.
  if (!env.isTest) app.use(morgan(env.isProduction ? 'tiny' : 'dev'));
  // After the logger, so refused requests still appear in the logs.
  app.use(requireOriginSecret);

  app.use('/api', apiRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
