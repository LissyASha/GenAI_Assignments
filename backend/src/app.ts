/**
 * Express application setup with all routes mounted under /api/v1/.
 *
 * Requirements: 10.1, 10.2, 9.1
 */

import express from 'express';
import uploadRouter from './routes/upload.js';
import analyzeRouter from './routes/analyze.js';
import reportsRouter from './routes/reports.js';
import historyRouter from './routes/history.js';
import { errorHandler, notFoundHandler } from './middleware/index.js';
import { config } from './config/index.js';

const app = express();

// Parse JSON request bodies
app.use(express.json());

// ── API v1 routes ────────────────────────────────────────────────────────────
app.use('/api/v1/upload', uploadRouter);
app.use('/api/v1/analyze', analyzeRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/history', historyRouter);

/**
 * GET /api/v1/config/menu — Returns menu/mode toggle state for the frontend.
 */
app.get('/api/v1/config/menu', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      menu: {
        currentSprintEnabled: config.menu.currentSprintEnabled,
        regressionEnabled: config.menu.regressionEnabled,
      },
      mode: {
        pixelEnabled: config.mode.pixelEnabled,
        textEnabled: config.mode.textEnabled,
        hybridEnabled: config.mode.hybridEnabled,
      },
    },
  });
});

// ── Catch-all and error handling ─────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
