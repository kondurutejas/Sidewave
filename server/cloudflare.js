import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import express from 'express';
import { createApp } from './app.js';

// Adapt D1's async statements to the interface used by the shared app.
const db = {
  prepare(sql) {
    const statement = (...args) => {
      const prepared = env.DB.prepare(sql);
      return args.length ? prepared.bind(...args) : prepared;
    };
    return {
      get: (...args) => statement(...args).first(),
      all: async (...args) => (await statement(...args).all()).results,
      run: (...args) => statement(...args).run(),
    };
  },
};

// Start even before LiveKit has been configured for the first deployment.
const app = express();
let api;
app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
app.use((req, res, next) => {
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    return res.status(503).json({ error: 'LiveKit has not been configured yet.' });
  }
  api ??= createApp({
    db,
    livekitUrl: env.LIVEKIT_URL,
    key: env.LIVEKIT_API_KEY,
    secret: env.LIVEKIT_API_SECRET,
  });
  return api(req, res, next);
});
app.listen(3000);
export default httpServerHandler({ port: 3000 });
