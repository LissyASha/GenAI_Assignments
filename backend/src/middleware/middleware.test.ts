import { describe, it, expect, vi } from 'vitest';
import { Request, Response, NextFunction } from 'express';
import { errorHandler } from './error-handler.js';
import { validateBody } from './validation.js';
import { notFoundHandler } from './not-found.js';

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

describe('Error Handler Middleware', () => {
  const next: NextFunction = vi.fn();

  it('should return 500 with generic error envelope for unknown errors', () => {
    const err = new Error('Something broke');
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Something broke',
        details: {},
      },
    });
  });

  it('should return 400 for VALIDATION_ERROR code', () => {
    const err = Object.assign(new Error('Bad input'), { code: 'VALIDATION_ERROR' });
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(400);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Bad input',
        details: {},
      },
    });
  });

  it('should return 404 for NOT_FOUND code', () => {
    const err = Object.assign(new Error('Resource missing'), { code: 'NOT_FOUND' });
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(404);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Resource missing',
        details: {},
      },
    });
  });

  it('should return 502 for VISION_API_ERROR code', () => {
    const err = Object.assign(new Error('Vision failed'), { code: 'VISION_API_ERROR' });
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(502);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'VISION_API_ERROR',
        message: 'Vision failed',
        details: {},
      },
    });
  });

  it('should include details from the error object', () => {
    const err = Object.assign(new Error('Storage issue'), {
      code: 'STORAGE_ERROR',
      details: { path: '/uploads/file.png' },
    });
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(500);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Storage issue',
        details: { path: '/uploads/file.png' },
      },
    });
  });

  it('should use default message when error has no message', () => {
    const err = Object.assign(new Error(''), { code: 'STORAGE_ERROR' });
    const req = mockRequest();
    const res = mockResponse();

    errorHandler(err, req, res, next);

    expect(res.statusCode).toBe(500);
    expect((res.jsonBody as any).error.message).toBe('An unexpected error occurred');
  });
});

describe('Validation Middleware', () => {
  it('should call next() when body is valid', () => {
    const schema = {
      name: { required: true, type: 'string' },
      age: { required: false, type: 'number' },
    };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { name: 'Alice', age: 30 },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.statusCode).toBe(200); // unchanged
  });

  it('should reject request without application/json Content-Type for POST', () => {
    const schema = { name: { required: true, type: 'string' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: { name: 'Alice' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect((res.jsonBody as any).error.code).toBe('VALIDATION_ERROR');
    expect((res.jsonBody as any).error.message).toContain('Content-Type');
  });

  it('should reject request without Content-Type header for PUT', () => {
    const schema = { data: { required: true, type: 'string' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'PUT',
      headers: {},
      body: { data: 'test' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect((res.jsonBody as any).error.details.received).toBe('none');
  });

  it('should not check Content-Type for GET requests', () => {
    const schema = { q: { required: false, type: 'string' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'GET',
      headers: { 'content-type': 'text/html' },
      body: {},
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('should return 400 when required field is missing', () => {
    const schema = {
      name: { required: true, type: 'string' },
      email: { required: true, type: 'string' },
    };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { name: 'Alice' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect((res.jsonBody as any).error.message).toContain('email');
    expect((res.jsonBody as any).error.details.field).toBe('email');
  });

  it('should return 400 when field type does not match', () => {
    const schema = { age: { required: true, type: 'number' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { age: 'twenty' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect((res.jsonBody as any).error.message).toContain('age');
    expect((res.jsonBody as any).error.details.expected).toBe('number');
    expect((res.jsonBody as any).error.details.received).toBe('string');
  });

  it('should skip type check for optional fields that are not present', () => {
    const schema = {
      name: { required: true, type: 'string' },
      nickname: { required: false, type: 'string' },
    };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { name: 'Alice' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('should detect array type correctly', () => {
    const schema = { tags: { required: true, type: 'array' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { tags: ['a', 'b'] },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('should reject non-array when array type is expected', () => {
    const schema = { tags: { required: true, type: 'array' } };
    const middleware = validateBody(schema);
    const req = mockRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { tags: 'not-an-array' },
    });
    const res = mockResponse();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect((res.jsonBody as any).error.details.expected).toBe('array');
    expect((res.jsonBody as any).error.details.received).toBe('string');
  });
});

describe('Not Found Handler', () => {
  it('should return 404 with NOT_FOUND error envelope', () => {
    const req = mockRequest({ method: 'GET', path: '/unknown' });
    const res = mockResponse();

    notFoundHandler(req, res);

    expect(res.statusCode).toBe(404);
    expect(res.jsonBody).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found: GET /unknown',
        details: {
          method: 'GET',
          path: '/unknown',
        },
      },
    });
  });

  it('should include the correct method and path for POST requests', () => {
    const req = mockRequest({ method: 'POST', path: '/api/nonexistent' });
    const res = mockResponse();

    notFoundHandler(req, res);

    expect(res.statusCode).toBe(404);
    expect((res.jsonBody as any).error.details.method).toBe('POST');
    expect((res.jsonBody as any).error.details.path).toBe('/api/nonexistent');
  });
});
