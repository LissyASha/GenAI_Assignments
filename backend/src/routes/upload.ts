import { Router } from 'express';
import { createUploadHandler } from '../services/upload-service.js';

/**
 * Upload route — POST /api/v1/upload
 *
 * Accepts a single image file via multipart/form-data (field name: "file").
 * Returns a success envelope with UploadResult on success,
 * or an error envelope (400, 413, 415, 500) on failure.
 *
 * Requirements: 10.1, 10.2, 1.4, 1.5, 1.6, 1.7, 1.8
 */
const uploadRouter = Router();

// The createUploadHandler middleware handles the full upload flow:
// - Receives file via Multer (field name: 'file')
// - Validates format and file size
// - Renames temp file to final UUID-based name
// - Returns UploadResult in success envelope or appropriate error envelope
uploadRouter.post('/', createUploadHandler());

export default uploadRouter;
