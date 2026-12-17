import 'dotenv/config';
import express from 'express';
import { createApiRouter } from '../apps/api/src/router.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

// Normalize serverless rewrite paths so /api/* always reaches the Express API router
app.use((req, _res, next) => {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = req.url === '/' ? '/api' : `/api${req.url}`;
  }
  next();
});

app.use('/api', createApiRouter());

export default app;
