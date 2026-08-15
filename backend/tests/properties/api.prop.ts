/**
 * Property 16: API response envelope format
 * Feature: visual-qa-automation, Property 16: API response envelope format
 *
 * Validates: Requirements 10.3, 10.4
 *
 * Properties tested:
 * 1. For any data value, createSuccessResponse returns exactly { success: true, data: value }
 * 2. For any code/message/details, createErrorResponse returns exactly { success: false, error: { code, message, details } }
 */

/**
 * Property 17: Request body validation
 * Feature: visual-qa-automation, Property 17: Request body validation
 *
 * Validates: Requirements 10.5
 *
 * Properties tested:
 * 1. For any POST request with non-JSON Content-Type → 400 with VALIDATION_ERROR mentioning Content-Type
 * 2. For any request missing a required field → 400 with VALIDATION_ERROR identifying the field
 * 3. For any request with wrong field type → 400 with VALIDATION_ERROR identifying expected vs received type
 */
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { Request, Response, NextFunction } from 'express';
import { validateBody, ValidationSchema } from '../../src/middleware/validation.js';
import { createSuccessResponse, createErrorResponse, ErrorCode } from '../../src/types/api.js';

/**
 * Helper to create a mock Express request.
 */
function mockRequest(overrides: Partial<Request> = {}): Request {
  return {
    method: 'GET',
    path: '/test',
    headers: {},
    body: {},
    ...overrides,
  } as unknown as Request;
}

/**
 * Helper to create a mock Express response with chained status/json.
 */
function mockResponse(): Response & { statusCode: number; jsonBody: unknown } {
  const res = {
    statusCode: 200,
    jsonBody: null as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.jsonBody = body;
      return res;
    },
  };
  return res as unknown as Response & { statusCode: number; jsonBody: unknown };
}

/**
 * Arbitrary for non-JSON Content-Type strings.
 * Filters out anything that includes 'application/json'.
 */
const nonJsonContentType = fc.oneof(
  fc.constant('text/plain'),
  fc.constant('text/html'),
  fc.constant('multipart/form-data'),
  fc.constant('application/xml'),
  fc.constant('application/x-www-form-urlencoded'),
  fc.constant(''),
  fc.string({ minLength: 0, maxLength: 50 }).filter(
    (s) => !s.toLowerCase().includes('application/json')
  )
);

/**
 * Object prototype property names that should be avoided in field generation
 * because `body[field]` would find them on the prototype rather than being undefined.
 */
const PROTOTYPE_KEYS = new Set(Object.getOwnPropertyNames(Object.prototype));

/**
 * Arbitrary for valid field names (non-empty alphanumeric strings).
 * Filters out Object prototype property names to avoid false positives.
 */
const fieldName = fc.string({ minLength: 1, maxLength: 20 }).filter(
  (s) => /^[a-zA-Z][a-zA-Z0-9_]*$/.test(s) && !PROTOTYPE_KEYS.has(s)
);

/**
 * Arbitrary for supported type names in the schema.
 */
const fieldType = fc.oneof(
  fc.constant('string'),
  fc.constant('number'),
  fc.constant('boolean'),
  fc.constant('object'),
  fc.constant('array')
);

/**
 * Generate a value that does NOT match the expected type.
 */
function wrongTypeValue(expectedType: string): fc.Arbitrary<unknown> {
  switch (expectedType) {
    case 'string':
      return fc.oneof(fc.integer(), fc.boolean(), fc.constant([1, 2]), fc.constant({ a: 1 }));
    case 'number':
      return fc.oneof(fc.string({ minLength: 1 }), fc.boolean(), fc.constant([1, 2]), fc.constant({ a: 1 }));
    case 'boolean':
      return fc.oneof(fc.string({ minLength: 1 }), fc.integer(), fc.constant([1, 2]), fc.constant({ a: 1 }));
    case 'object':
      return fc.oneof(fc.string({ minLength: 1 }), fc.integer(), fc.boolean(), fc.constant([1, 2]));
    case 'array':
      return fc.oneof(fc.string({ minLength: 1 }), fc.integer(), fc.boolean(), fc.constant({ a: 1 }));
    default:
      return fc.string({ minLength: 1 });
  }
}

/**
 * Generate a value that matches the expected type.
 */
function correctTypeValue(type: string): fc.Arbitrary<unknown> {
  switch (type) {
    case 'string':
      return fc.string({ minLength: 1 });
    case 'number':
      return fc.integer();
    case 'boolean':
      return fc.boolean();
    case 'object':
      return fc.constant({ key: 'value' });
    case 'array':
      return fc.constant([1, 2, 3]);
    default:
      return fc.string({ minLength: 1 });
  }
}

// ─── Arbitraries for Property 16 ─────────────────────────────────────────────

// Arbitrary for any JSON-serializable data value
const anyDataArb = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.boolean(),
  fc.constant(null),
  fc.array(fc.string()),
  fc.record({ id: fc.string(), value: fc.integer() }),
  fc.array(fc.record({ name: fc.string(), score: fc.integer() }))
);

// Arbitrary for valid ErrorCode values
const errorCodeArb: fc.Arbitrary<ErrorCode> = fc.constantFrom(
  'NO_FILE_PROVIDED',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_FORMAT',
  'STORAGE_ERROR',
  'VISION_API_ERROR',
  'VISION_API_TIMEOUT',
  'REPORT_API_ERROR',
  'REPORT_API_TIMEOUT',
  'REPORT_GENERATION_FAILED',
  'NOT_FOUND',
  'VALIDATION_ERROR',
  'HISTORY_STORAGE_ERROR'
);

// Arbitrary for error message strings
const messageArb = fc.string({ minLength: 1, maxLength: 500 });

// Arbitrary for details object (Record<string, unknown>)
const detailsArb = fc.record({
  field: fc.string(),
  expected: fc.string(),
  received: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
}, { requiredKeys: [] });

describe('Feature: visual-qa-automation, Property 16: API response envelope format', () => {
  describe('Property 16.1: createSuccessResponse returns exactly { success: true, data: value }', () => {
    it('for any data value, the response has success=true and data equals the input', () => {
      /**
       * Validates: Requirements 10.3, 10.4
       */
      fc.assert(
        fc.property(anyDataArb, (data) => {
          const result = createSuccessResponse(data);

          // Structure check: exactly two keys
          expect(Object.keys(result).sort()).toEqual(['data', 'success']);

          // success must be boolean true
          expect(result.success).toBe(true);

          // data must be strictly equal to the input
          expect(result.data).toEqual(data);
        }),
        { numRuns: 100 }
      );
    });

    it('for complex nested objects, the data is preserved without mutation', () => {
      /**
       * Validates: Requirements 10.3, 10.4
       */
      const complexDataArb = fc.record({
        fileId: fc.uuid(),
        originalName: fc.string({ minLength: 1 }),
        size: fc.nat(),
        format: fc.constantFrom('image/png', 'image/jpeg', 'image/webp'),
        storedPath: fc.string({ minLength: 1 }),
        uploadedAt: fc.date().map((d) => d.toISOString()),
      });

      fc.assert(
        fc.property(complexDataArb, (data) => {
          const result = createSuccessResponse(data);

          expect(result.success).toBe(true);
          expect(result.data).toEqual(data);
          // Verify the envelope has no extra keys
          expect(Object.keys(result)).toHaveLength(2);
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 16.2: createErrorResponse returns exactly { success: false, error: { code, message, details } }', () => {
    it('for any code/message/details, the response matches the error envelope spec', () => {
      /**
       * Validates: Requirements 10.3, 10.4
       */
      fc.assert(
        fc.property(errorCodeArb, messageArb, detailsArb, (code, message, details) => {
          const result = createErrorResponse(code, message, details);

          // Top-level structure: exactly two keys
          expect(Object.keys(result).sort()).toEqual(['error', 'success']);

          // success must be boolean false
          expect(result.success).toBe(false);

          // error must be an object with exactly three keys
          expect(Object.keys(result.error).sort()).toEqual(['code', 'details', 'message']);

          // error fields match inputs
          expect(result.error.code).toBe(code);
          expect(result.error.message).toBe(message);
          expect(result.error.details).toEqual(details);

          // Type checks
          expect(typeof result.error.code).toBe('string');
          expect(typeof result.error.message).toBe('string');
          expect(typeof result.error.details).toBe('object');
        }),
        { numRuns: 100 }
      );
    });

    it('when details is omitted, it defaults to an empty object', () => {
      /**
       * Validates: Requirements 10.3, 10.4
       */
      fc.assert(
        fc.property(errorCodeArb, messageArb, (code, message) => {
          const result = createErrorResponse(code, message);

          expect(result.success).toBe(false);
          expect(result.error.code).toBe(code);
          expect(result.error.message).toBe(message);
          expect(result.error.details).toEqual({});
        }),
        { numRuns: 100 }
      );
    });
  });
});

describe('Feature: visual-qa-automation, Property 17: Request body validation', () => {
  describe('Property 17.1: Non-JSON Content-Type returns 400 with VALIDATION_ERROR mentioning Content-Type', () => {
    it('for any POST request with non-JSON Content-Type, middleware returns 400 with VALIDATION_ERROR', () => {
      /**
       * Validates: Requirements 10.5
       */
      fc.assert(
        fc.property(
          nonJsonContentType,
          // Generate a schema with at least one field (so the middleware isn't trivially empty)
          fieldName,
          fieldType,
          (contentType, name, type) => {
            const schema: ValidationSchema = {
              [name]: { required: true, type },
            };
            const middleware = validateBody(schema);

            const req = mockRequest({
              method: 'POST',
              headers: { 'content-type': contentType },
              body: { [name]: 'someValue' },
            });
            const res = mockResponse();
            const next = vi.fn();

            middleware(req, res, next);

            // Should return 400
            expect(res.statusCode).toBe(400);

            // Should not call next
            expect(next).not.toHaveBeenCalled();

            // Response must be error envelope with VALIDATION_ERROR
            const body = res.jsonBody as any;
            expect(body.success).toBe(false);
            expect(body.error.code).toBe('VALIDATION_ERROR');

            // Message must mention Content-Type
            expect(body.error.message.toLowerCase()).toContain('content-type');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('for any PUT/PATCH request with non-JSON Content-Type, middleware returns 400 with VALIDATION_ERROR', () => {
      /**
       * Validates: Requirements 10.5
       */
      fc.assert(
        fc.property(
          nonJsonContentType,
          fc.oneof(fc.constant('PUT'), fc.constant('PATCH')),
          fieldName,
          fieldType,
          (contentType, method, name, type) => {
            const schema: ValidationSchema = {
              [name]: { required: true, type },
            };
            const middleware = validateBody(schema);

            const req = mockRequest({
              method,
              headers: { 'content-type': contentType },
              body: { [name]: 'someValue' },
            });
            const res = mockResponse();
            const next = vi.fn();

            middleware(req, res, next);

            expect(res.statusCode).toBe(400);
            expect(next).not.toHaveBeenCalled();

            const body = res.jsonBody as any;
            expect(body.success).toBe(false);
            expect(body.error.code).toBe('VALIDATION_ERROR');
            expect(body.error.message.toLowerCase()).toContain('content-type');
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 17.2: Missing required field returns 400 with VALIDATION_ERROR identifying the field', () => {
    it('for any request missing a required field, middleware returns 400 identifying that field', () => {
      /**
       * Validates: Requirements 10.5
       */
      fc.assert(
        fc.property(
          // Generate 2-4 required field names (unique)
          fc.uniqueArray(fieldName, { minLength: 2, maxLength: 4 }),
          fieldType,
          // Index to determine which field to omit
          fc.nat(),
          (fieldNames, type, omitSeed) => {
            // Create a schema where all fields are required
            const schema: ValidationSchema = {};
            for (const name of fieldNames) {
              schema[name] = { required: true, type };
            }

            // Pick one field to omit from the body (deterministic based on seed)
            const omittedIndex = omitSeed % fieldNames.length;
            const omittedField = fieldNames[omittedIndex];

            // Build a body that provides all fields except the omitted one
            const body: Record<string, unknown> = {};
            for (const name of fieldNames) {
              if (name !== omittedField) {
                // Provide a value of the correct type
                switch (type) {
                  case 'string': body[name] = 'value'; break;
                  case 'number': body[name] = 42; break;
                  case 'boolean': body[name] = true; break;
                  case 'object': body[name] = { key: 'val' }; break;
                  case 'array': body[name] = [1, 2]; break;
                }
              }
            }

            const middleware = validateBody(schema);
            const req = mockRequest({
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body,
            });
            const res = mockResponse();
            const next = vi.fn();

            middleware(req, res, next);

            // Should return 400
            expect(res.statusCode).toBe(400);
            expect(next).not.toHaveBeenCalled();

            // Response must be error envelope with VALIDATION_ERROR
            const responseBody = res.jsonBody as any;
            expect(responseBody.success).toBe(false);
            expect(responseBody.error.code).toBe('VALIDATION_ERROR');

            // Error must identify the missing field — either in message or details.
            // The middleware validates in schema key order, so it reports the first
            // missing field it encounters during iteration.
            const errorMessage = responseBody.error.message as string;
            const errorDetails = responseBody.error.details as Record<string, unknown>;

            const schemaKeys = Object.keys(schema);
            const firstMissing = schemaKeys.find((k) => body[k] === undefined)!;

            expect(
              errorMessage.includes(firstMissing) || errorDetails.field === firstMissing
            ).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 17.3: Wrong field type returns 400 with VALIDATION_ERROR identifying expected vs received type', () => {
    it('for any request with a field of wrong type, middleware returns 400 identifying expected and received types', () => {
      /**
       * Validates: Requirements 10.5
       */
      fc.assert(
        fc.property(
          fieldName,
          fieldType,
          (name, expectedType) => {
            const schema: ValidationSchema = {
              [name]: { required: true, type: expectedType },
            };

            // Generate a value that does NOT match the expected type
            const wrongValue = fc.sample(wrongTypeValue(expectedType), 1)[0];

            const middleware = validateBody(schema);
            const req = mockRequest({
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: { [name]: wrongValue },
            });
            const res = mockResponse();
            const next = vi.fn();

            middleware(req, res, next);

            // Should return 400
            expect(res.statusCode).toBe(400);
            expect(next).not.toHaveBeenCalled();

            // Response must be error envelope with VALIDATION_ERROR
            const responseBody = res.jsonBody as any;
            expect(responseBody.success).toBe(false);
            expect(responseBody.error.code).toBe('VALIDATION_ERROR');

            // Error details must identify expected type
            expect(responseBody.error.details.expected).toBe(expectedType);

            // Error details must identify received type
            const actualType = Array.isArray(wrongValue) ? 'array' : typeof wrongValue;
            expect(responseBody.error.details.received).toBe(actualType);

            // Error must identify the field
            const errorMessage = responseBody.error.message as string;
            const errorDetails = responseBody.error.details as Record<string, unknown>;
            expect(
              errorMessage.includes(name) || errorDetails.field === name
            ).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
