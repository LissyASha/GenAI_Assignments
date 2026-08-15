import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import type { UploadResult } from '../types/index.js';
import type { ErrorResponse } from '../types/api.js';
import { createErrorResponse } from '../types/api.js';
import type { Request, Response, NextFunction } from 'express';

/**
 * Upload Service with Multer integration for the Visual QA Automation system.
 *
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8
 */

// ─── MIME type to extension mapping ──────────────────────────────────────────

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

// Reverse: extension to possible MIME types
const EXT_TO_MIME: Record<string, string[]> = {
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
  webp: ['image/webp'],
};

/**
 * Extracts the file extension from a MIME type.
 */
function extFromMime(mimetype: string): string | undefined {
  return MIME_TO_EXT[mimetype];
}

/**
 * Checks if a MIME type is accepted based on the configured accepted formats.
 */
function isFormatAccepted(mimetype: string, acceptedFormats: string[]): boolean {
  const ext = extFromMime(mimetype);
  if (!ext) return false;

  // Check if the extension (or its equivalent) is in the accepted list
  // e.g., 'image/jpeg' maps to 'jpeg', accept if 'jpeg' or 'jpg' is in list
  return acceptedFormats.some((format) => {
    const mimes = EXT_TO_MIME[format];
    return mimes ? mimes.includes(mimetype) : false;
  });
}

/**
 * Ensures the upload storage directory exists, creating it if necessary.
 */
export async function ensureUploadDirectory(storagePath: string): Promise<void> {
  await fs.mkdir(storagePath, { recursive: true });
}

/**
 * Creates a Multer storage engine configured with UUID-based filenames.
 * Files are written to a temp location first, then renamed on success.
 */
function createDiskStorage(storagePath: string): multer.StorageEngine {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, storagePath);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || `.${extFromMime(file.mimetype) ?? 'bin'}`;
      const fileId = uuidv4();
      // Use a temp prefix that will be renamed on successful validation
      const tempFilename = `_tmp_${fileId}${ext}`;
      cb(null, tempFilename);
    },
  });
}

/**
 * Creates the configured Multer middleware instance.
 * This handles only the file reception — validation is done post-upload.
 */
export function createMulterMiddleware(uploadConfig?: {
  maxSizeMb: number;
  acceptedFormats: string[];
  storagePath: string;
}): multer.Multer {
  const cfg = uploadConfig ?? config.upload;
  const maxSizeBytes = cfg.maxSizeMb * 1024 * 1024;

  return multer({
    storage: createDiskStorage(cfg.storagePath),
    limits: {
      fileSize: maxSizeBytes,
    },
  });
}

/**
 * Processes an uploaded file: validates format, renames temp file to final name,
 * and returns a structured UploadResult.
 *
 * @param file - The Multer file object from the request
 * @param uploadConfig - Optional config override (defaults to global config)
 * @returns UploadResult on success
 * @throws Object with code and message on validation/storage failure
 */
export async function processUpload(
  file: Express.Multer.File,
  uploadConfig?: { maxSizeMb: number; acceptedFormats: string[]; storagePath: string }
): Promise<UploadResult> {
  const cfg = uploadConfig ?? config.upload;
  const maxSizeBytes = cfg.maxSizeMb * 1024 * 1024;

  // Validate file size
  if (file.size > maxSizeBytes) {
    // Clean up the temp file
    await cleanupFile(file.path);
    throw {
      code: 'FILE_TOO_LARGE' as const,
      message: `File size ${file.size} bytes exceeds maximum allowed size of ${maxSizeBytes} bytes (${cfg.maxSizeMb} MB)`,
      details: { maxSizeMb: cfg.maxSizeMb, actualSize: file.size },
    };
  }

  // Validate MIME type
  if (!isFormatAccepted(file.mimetype, cfg.acceptedFormats)) {
    // Clean up the temp file
    await cleanupFile(file.path);
    throw {
      code: 'UNSUPPORTED_FORMAT' as const,
      message: `File format "${file.mimetype}" is not supported. Accepted formats: ${cfg.acceptedFormats.join(', ')}`,
      details: { mimetype: file.mimetype, acceptedFormats: cfg.acceptedFormats },
    };
  }

  // Rename temp file to final filename (remove _tmp_ prefix)
  const tempFilename = path.basename(file.path);
  const finalFilename = tempFilename.replace(/^_tmp_/, '');
  const finalPath = path.join(cfg.storagePath, finalFilename);

  try {
    await fs.rename(file.path, finalPath);
  } catch (err) {
    // Clean up temp file on rename failure
    await cleanupFile(file.path);
    throw {
      code: 'STORAGE_ERROR' as const,
      message: 'Failed to store uploaded file',
      details: { error: err instanceof Error ? err.message : String(err) },
    };
  }

  // Extract fileId from filename (UUID part)
  const fileId = finalFilename.replace(path.extname(finalFilename), '');

  const result: UploadResult = {
    fileId,
    originalName: file.originalname,
    size: file.size,
    format: file.mimetype,
    storedPath: path.relative(process.cwd(), finalPath).replace(/\\/g, '/'),
    uploadedAt: new Date().toISOString(),
  };

  return result;
}

/**
 * Safely removes a file from disk, ignoring errors if the file doesn't exist.
 */
async function cleanupFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch {
    // File may already be gone — ignore cleanup errors
  }
}

/**
 * Express middleware that handles the full upload flow:
 * 1. Receives file via Multer
 * 2. Validates format and size
 * 3. Renames from temp to final
 * 4. Returns UploadResult or error response
 */
export function createUploadHandler(uploadConfig?: {
  maxSizeMb: number;
  acceptedFormats: string[];
  storagePath: string;
}) {
  const cfg = uploadConfig ?? config.upload;
  const upload = createMulterMiddleware(cfg);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Use Multer to receive a single file with field name 'file'
    upload.single('file')(req, res, async (multerErr: unknown) => {
      try {
        // Handle Multer errors (e.g., file too large at stream level)
        if (multerErr) {
          if (multerErr instanceof multer.MulterError) {
            if (multerErr.code === 'LIMIT_FILE_SIZE') {
              res.status(413).json(
                createErrorResponse(
                  'FILE_TOO_LARGE',
                  `File exceeds maximum allowed size of ${cfg.maxSizeMb} MB`,
                  { maxSizeMb: cfg.maxSizeMb }
                )
              );
              return;
            }
          }
          res.status(500).json(
            createErrorResponse('STORAGE_ERROR', 'File upload failed', {
              error: multerErr instanceof Error ? multerErr.message : String(multerErr),
            })
          );
          return;
        }

        // Check if file was provided
        if (!req.file) {
          res.status(400).json(
            createErrorResponse('NO_FILE_PROVIDED', 'No file was provided in the request', {})
          );
          return;
        }

        // Process the upload (validate + rename)
        const result = await processUpload(req.file, cfg);
        res.status(200).json({ success: true, data: result });
      } catch (err: unknown) {
        // Handle structured errors from processUpload
        if (err && typeof err === 'object' && 'code' in err) {
          const uploadErr = err as { code: string; message: string; details: Record<string, unknown> };
          const statusMap: Record<string, number> = {
            FILE_TOO_LARGE: 413,
            UNSUPPORTED_FORMAT: 415,
            STORAGE_ERROR: 500,
          };
          const status = statusMap[uploadErr.code] ?? 500;
          res.status(status).json(
            createErrorResponse(
              uploadErr.code as Parameters<typeof createErrorResponse>[0],
              uploadErr.message,
              uploadErr.details
            )
          );
          return;
        }

        // Unexpected errors
        res.status(500).json(
          createErrorResponse('STORAGE_ERROR', 'An unexpected error occurred during upload', {
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    });
  };
}
