/**
 * Server startup with config validation.
 *
 * Ensures the upload directory exists, then starts the Express server
 * on the configured port.
 *
 * Requirements: 10.1, 10.2, 9.1
 */

import app from './app.js';
import { config } from './config/index.js';
import { ensureUploadDirectory } from './services/upload-service.js';

async function start(): Promise<void> {
  // Ensure the upload storage directory exists before accepting requests
  await ensureUploadDirectory(config.upload.storagePath);

  app.listen(config.app.port, () => {
    console.log(`Visual QA Backend listening on port ${config.app.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
