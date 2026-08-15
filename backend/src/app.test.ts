/**
 * Tests for the Express app entry point (app.ts).
 *
 * Validates route mounting and the /api/v1/config/menu endpoint.
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';

// Mock the config module before importing app
vi.mock('./config/index.js', () => ({
  config: {
    menu: {
      currentSprintEnabled: true,
      regressionEnabled: false,
    },
    mode: {
      pixelEnabled: true,
      textEnabled: false,
      hybridEnabled: true,
    },
    upload: {
      maxSizeMb: 5,
      acceptedFormats: ['png', 'jpg'],
      storagePath: './uploads',
    },
    pixel: {
      diffThreshold: 5,
    },
    history: {
      retentionDays: 30,
      storagePath: './history',
    },
    hybrid: {
      analysisTimeoutMs: 30000,
    },
    app: {
      port: 3000,
    },
    vision: {
      modelName: 'test',
      apiKey: 'test',
      apiUrl: 'http://test',
      timeoutMs: 30000,
    },
    report: {
      modelName: 'test',
      apiKey: 'test',
      apiUrl: 'http://test',
      timeoutMs: 30000,
    },
  },
}));

// Import app after mocks are set up
import app from './app.js';

describe('GET /api/v1/config/menu', () => {
  it('should return menu and mode toggle state', async () => {
    const res = await request(app).get('/api/v1/config/menu');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        menu: {
          currentSprintEnabled: true,
          regressionEnabled: false,
        },
        mode: {
          pixelEnabled: true,
          textEnabled: false,
          hybridEnabled: true,
        },
      },
    });
  });
});

describe('Not Found Handler', () => {
  it('should return 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
  });
});
