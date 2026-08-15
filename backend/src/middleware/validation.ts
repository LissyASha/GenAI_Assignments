/**
 * Request body validation middleware factory.
 *
 * Requirements: 10.4, 10.5
 */

import { Request, Response, NextFunction } from 'express';
import { createErrorResponse } from '../types/api.js';

/**
 * Schema definition for body validation.
 * Each key is a field name, value describes the expected type and whether it's required.
 */
export interface FieldSchema {
  required: boolean;
  type: string;
}

export type ValidationSchema = Record<string, FieldSchema>;

/**
 * Middleware factory that validates the request body against a schema.
 *
 * - Checks Content-Type is application/json for POST, PUT, PATCH methods
 * - Validates required fields are present
 * - Validates field types match the schema
 *
 * Returns 400 VALIDATION_ERROR with details identifying the specific failure.
 */
export function validateBody(schema: ValidationSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();

    // Check Content-Type for methods that carry a body
    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      const contentType = req.headers['content-type'] || '';
      if (!contentType.includes('application/json')) {
        res.status(400).json(
          createErrorResponse('VALIDATION_ERROR', 'Content-Type must be application/json', {
            received: contentType || 'none',
          })
        );
        return;
      }
    }

    const body = req.body;

    // Validate each field in the schema
    for (const [field, rule] of Object.entries(schema)) {
      const value = body?.[field];

      // Check required fields
      if (rule.required && (value === undefined || value === null)) {
        res.status(400).json(
          createErrorResponse('VALIDATION_ERROR', `Missing required field: ${field}`, {
            field,
            expected: rule.type,
          })
        );
        return;
      }

      // Check type if value is present
      if (value !== undefined && value !== null) {
        const actualType = Array.isArray(value) ? 'array' : typeof value;
        if (actualType !== rule.type) {
          res.status(400).json(
            createErrorResponse('VALIDATION_ERROR', `Invalid type for field: ${field}`, {
              field,
              expected: rule.type,
              received: actualType,
            })
          );
          return;
        }
      }
    }

    next();
  };
}
