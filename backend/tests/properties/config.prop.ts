/**
 * Property 15: Configuration defaults and validation
 * Feature: visual-qa-automation, Property 15: Configuration defaults and validation
 *
 * Validates: Requirements 9.3, 9.4, 9.5
 *
 * Properties tested:
 * 1. Missing required vars cause failure with named error
 * 2. Out-of-range numeric values cause failure
 * 3. Absent optional vars receive documented defaults
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { loadConfig } from '../../src/config/index.js';

// All required environment variable names
const REQUIRED_VARS = [
  'VISION_MODEL_NAME',
  'VISION_API_KEY',
  'VISION_API_URL',
  'REPORT_MODEL_NAME',
  'REPORT_API_KEY',
  'REPORT_API_URL',
];

// Build a complete valid env object with all required vars present
function buildValidEnv(): Record<string, string> {
  return {
    VISION_MODEL_NAME: 'jina-vision-v1',
    VISION_API_KEY: 'sk-test-key-123',
    VISION_API_URL: 'https://api.jina.ai/v1',
    REPORT_MODEL_NAME: 'groq-llama-v1',
    REPORT_API_KEY: 'gsk-test-key-456',
    REPORT_API_URL: 'https://api.groq.com/v1',
  };
}

describe('Feature: visual-qa-automation, Property 15: Configuration defaults and validation', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Mock process.exit to throw so we can catch validation failures
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: number | string | null | undefined) => {
      throw new Error(`process.exit(${code})`);
    });
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    exitSpy.mockRestore();
    errorSpy.mockRestore();
  });

  describe('Property 15.1: Missing required vars cause failure with named error', () => {
    it('for any subset of required vars that are missing, loadConfig must fail with an error mentioning the missing variable name', () => {
      /**
       * Validates: Requirements 9.3
       */
      fc.assert(
        fc.property(
          // Generate a non-empty subset of required vars to remove
          fc.subarray(REQUIRED_VARS, { minLength: 1, maxLength: REQUIRED_VARS.length }),
          (missingVars) => {
            // Build env with some required vars missing
            const env = buildValidEnv();
            for (const varName of missingVars) {
              delete env[varName];
            }

            // Reset mocks for this iteration
            errorSpy.mockClear();
            exitSpy.mockClear();

            // loadConfig should fail
            expect(() => loadConfig(env)).toThrow('process.exit');

            // process.exit should have been called with 1
            expect(exitSpy).toHaveBeenCalledWith(1);

            // The error message should mention the first missing variable name
            // (validation checks in order, so first missing var triggers exit)
            const firstMissing = REQUIRED_VARS.find((v) => missingVars.includes(v))!;
            const errorCall = errorSpy.mock.calls[0]?.[0] as string;
            expect(errorCall).toContain(firstMissing);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 15.2: Out-of-range numeric values cause failure', () => {
    // Define numeric vars with their valid ranges
    const numericVars = [
      { name: 'APP_PORT', min: 1024, max: 65535 },
      { name: 'PIXEL_DIFF_THRESHOLD', min: 0, max: 100 },
      { name: 'UPLOAD_MAX_SIZE_MB', min: 1, max: 50 },
      { name: 'HISTORY_RETENTION_DAYS', min: 1, max: 365 },
    ];

    it('for any numeric value outside its valid range, loadConfig must fail', () => {
      /**
       * Validates: Requirements 9.4
       */
      fc.assert(
        fc.property(
          // Pick a numeric var
          fc.integer({ min: 0, max: numericVars.length - 1 }),
          // Generate either a value below min or above max
          fc.boolean(),
          fc.integer({ min: 1, max: 10000 }),
          (varIndex, belowMin, offset) => {
            const varDef = numericVars[varIndex];
            const outOfRangeValue = belowMin
              ? varDef.min - offset  // below minimum
              : varDef.max + offset; // above maximum

            const env = buildValidEnv();
            env[varDef.name] = String(outOfRangeValue);

            // Reset mocks
            errorSpy.mockClear();
            exitSpy.mockClear();

            // loadConfig should fail
            expect(() => loadConfig(env)).toThrow('process.exit');

            // process.exit should have been called with 1
            expect(exitSpy).toHaveBeenCalledWith(1);

            // The error message should mention the variable name
            const errorCall = errorSpy.mock.calls[0]?.[0] as string;
            expect(errorCall).toContain(varDef.name);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 15.3: Absent optional vars receive documented defaults', () => {
    it('when all required vars present but no optional vars, defaults must be applied correctly', () => {
      /**
       * Validates: Requirements 9.5
       */
      fc.assert(
        fc.property(
          // Generate random but valid values for the required vars
          fc.record({
            VISION_MODEL_NAME: fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
            VISION_API_KEY: fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
            VISION_API_URL: fc.string({ minLength: 1, maxLength: 100 }).filter((s) => s.trim().length > 0),
            REPORT_MODEL_NAME: fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
            REPORT_API_KEY: fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
            REPORT_API_URL: fc.string({ minLength: 1, maxLength: 100 }).filter((s) => s.trim().length > 0),
          }),
          (requiredVars) => {
            // Only required vars, no optional vars set
            const env: Record<string, string> = { ...requiredVars };

            // Reset mocks
            errorSpy.mockClear();
            exitSpy.mockClear();

            // loadConfig should succeed
            const config = loadConfig(env);

            // Verify documented defaults
            expect(config.app.port).toBe(3000);
            expect(config.pixel.diffThreshold).toBe(5);
            expect(config.upload.maxSizeMb).toBe(5);
            expect(config.history.retentionDays).toBe(30);
            expect(config.upload.acceptedFormats).toEqual(['png', 'jpg', 'jpeg', 'webp']);
            expect(config.upload.storagePath).toBe('./uploads');
            expect(config.history.storagePath).toBe('./history');
            expect(config.vision.timeoutMs).toBe(30000);
            expect(config.report.timeoutMs).toBe(30000);
            expect(config.hybrid.analysisTimeoutMs).toBe(30000);
            expect(config.menu.currentSprintEnabled).toBe(true);
            expect(config.menu.regressionEnabled).toBe(true);
            expect(config.mode.pixelEnabled).toBe(true);
            expect(config.mode.textEnabled).toBe(true);
            expect(config.mode.hybridEnabled).toBe(true);

            // process.exit should NOT have been called
            expect(exitSpy).not.toHaveBeenCalled();
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
