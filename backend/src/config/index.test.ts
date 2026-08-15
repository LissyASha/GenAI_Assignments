import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadConfig } from './index.js';

/**
 * Helper to create a valid env object with all required variables set.
 */
function validEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    VISION_MODEL_NAME: 'jina-clip-v1',
    VISION_API_KEY: 'sk-test-vision-key',
    VISION_API_URL: 'https://api.jina.ai/v1',
    REPORT_MODEL_NAME: 'llama3-70b',
    REPORT_API_KEY: 'sk-test-report-key',
    REPORT_API_URL: 'https://api.groq.com/openai/v1',
    ...overrides,
  };
}

describe('Config Loader - loadConfig()', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    exitSpy.mockRestore();
    errorSpy.mockRestore();
  });

  describe('Required variables', () => {
    it('should load successfully when all required variables are present', () => {
      const config = loadConfig(validEnv());
      expect(config.vision.modelName).toBe('jina-clip-v1');
      expect(config.vision.apiKey).toBe('sk-test-vision-key');
      expect(config.vision.apiUrl).toBe('https://api.jina.ai/v1');
      expect(config.report.modelName).toBe('llama3-70b');
      expect(config.report.apiKey).toBe('sk-test-report-key');
      expect(config.report.apiUrl).toBe('https://api.groq.com/openai/v1');
    });

    it('should exit with error when VISION_MODEL_NAME is missing', () => {
      const env = validEnv();
      delete (env as any).VISION_MODEL_NAME;
      expect(() => loadConfig(env)).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('VISION_MODEL_NAME')
      );
    });

    it('should exit with error when VISION_API_KEY is missing', () => {
      const env = validEnv();
      delete (env as any).VISION_API_KEY;
      expect(() => loadConfig(env)).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('VISION_API_KEY')
      );
    });

    it('should exit with error when REPORT_API_URL is missing', () => {
      const env = validEnv();
      delete (env as any).REPORT_API_URL;
      expect(() => loadConfig(env)).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('REPORT_API_URL')
      );
    });

    it('should exit with error when a required variable is empty string', () => {
      const env = validEnv({ VISION_API_KEY: '' });
      expect(() => loadConfig(env)).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('VISION_API_KEY')
      );
    });

    it('should exit with error when a required variable is whitespace only', () => {
      const env = validEnv({ REPORT_MODEL_NAME: '   ' });
      expect(() => loadConfig(env)).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('REPORT_MODEL_NAME')
      );
    });
  });

  describe('Default values for optional variables', () => {
    it('should apply default port 3000', () => {
      const config = loadConfig(validEnv());
      expect(config.app.port).toBe(3000);
    });

    it('should apply default pixel diff threshold of 5', () => {
      const config = loadConfig(validEnv());
      expect(config.pixel.diffThreshold).toBe(5);
    });

    it('should apply default upload max size of 5 MB', () => {
      const config = loadConfig(validEnv());
      expect(config.upload.maxSizeMb).toBe(5);
    });

    it('should apply default retention days of 30', () => {
      const config = loadConfig(validEnv());
      expect(config.history.retentionDays).toBe(30);
    });

    it('should apply default accepted formats', () => {
      const config = loadConfig(validEnv());
      expect(config.upload.acceptedFormats).toEqual(['png', 'jpg', 'jpeg', 'webp']);
    });

    it('should apply default upload storage path', () => {
      const config = loadConfig(validEnv());
      expect(config.upload.storagePath).toBe('./uploads');
    });

    it('should apply default history storage path', () => {
      const config = loadConfig(validEnv());
      expect(config.history.storagePath).toBe('./history');
    });

    it('should apply default timeout values', () => {
      const config = loadConfig(validEnv());
      expect(config.vision.timeoutMs).toBe(30000);
      expect(config.report.timeoutMs).toBe(30000);
      expect(config.hybrid.analysisTimeoutMs).toBe(30000);
    });

    it('should apply default boolean toggles as true', () => {
      const config = loadConfig(validEnv());
      expect(config.menu.currentSprintEnabled).toBe(true);
      expect(config.menu.regressionEnabled).toBe(true);
      expect(config.mode.pixelEnabled).toBe(true);
      expect(config.mode.textEnabled).toBe(true);
      expect(config.mode.hybridEnabled).toBe(true);
    });
  });

  describe('Numeric range validation', () => {
    it('should accept port at lower bound (1024)', () => {
      const config = loadConfig(validEnv({ APP_PORT: '1024' }));
      expect(config.app.port).toBe(1024);
    });

    it('should accept port at upper bound (65535)', () => {
      const config = loadConfig(validEnv({ APP_PORT: '65535' }));
      expect(config.app.port).toBe(65535);
    });

    it('should exit when port is below range', () => {
      expect(() => loadConfig(validEnv({ APP_PORT: '1023' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('APP_PORT')
      );
    });

    it('should exit when port is above range', () => {
      expect(() => loadConfig(validEnv({ APP_PORT: '65536' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('APP_PORT')
      );
    });

    it('should exit when port is not a number', () => {
      expect(() => loadConfig(validEnv({ APP_PORT: 'abc' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('APP_PORT')
      );
    });

    it('should exit when threshold is negative', () => {
      expect(() => loadConfig(validEnv({ PIXEL_DIFF_THRESHOLD: '-1' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('PIXEL_DIFF_THRESHOLD')
      );
    });

    it('should accept threshold at 0', () => {
      const config = loadConfig(validEnv({ PIXEL_DIFF_THRESHOLD: '0' }));
      expect(config.pixel.diffThreshold).toBe(0);
    });

    it('should accept threshold at 100', () => {
      const config = loadConfig(validEnv({ PIXEL_DIFF_THRESHOLD: '100' }));
      expect(config.pixel.diffThreshold).toBe(100);
    });

    it('should exit when threshold is above 100', () => {
      expect(() => loadConfig(validEnv({ PIXEL_DIFF_THRESHOLD: '101' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('PIXEL_DIFF_THRESHOLD')
      );
    });

    it('should exit when max size MB is 0', () => {
      expect(() => loadConfig(validEnv({ UPLOAD_MAX_SIZE_MB: '0' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('UPLOAD_MAX_SIZE_MB')
      );
    });

    it('should exit when max size MB is above 50', () => {
      expect(() => loadConfig(validEnv({ UPLOAD_MAX_SIZE_MB: '51' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('UPLOAD_MAX_SIZE_MB')
      );
    });

    it('should exit when retention days is 0', () => {
      expect(() => loadConfig(validEnv({ HISTORY_RETENTION_DAYS: '0' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('HISTORY_RETENTION_DAYS')
      );
    });

    it('should exit when retention days is above 365', () => {
      expect(() => loadConfig(validEnv({ HISTORY_RETENTION_DAYS: '366' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('HISTORY_RETENTION_DAYS')
      );
    });

    it('should exit when a numeric value is a float', () => {
      expect(() => loadConfig(validEnv({ APP_PORT: '3000.5' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('APP_PORT')
      );
    });
  });

  describe('Boolean parsing', () => {
    it('should parse "true" as true', () => {
      const config = loadConfig(validEnv({ MENU_CURRENT_SPRINT_ENABLED: 'true' }));
      expect(config.menu.currentSprintEnabled).toBe(true);
    });

    it('should parse "false" as false', () => {
      const config = loadConfig(validEnv({ MENU_CURRENT_SPRINT_ENABLED: 'false' }));
      expect(config.menu.currentSprintEnabled).toBe(false);
    });

    it('should parse "TRUE" (case-insensitive) as true', () => {
      const config = loadConfig(validEnv({ MODE_PIXEL_ENABLED: 'TRUE' }));
      expect(config.mode.pixelEnabled).toBe(true);
    });

    it('should parse "False" (case-insensitive) as false', () => {
      const config = loadConfig(validEnv({ MODE_TEXT_ENABLED: 'False' }));
      expect(config.mode.textEnabled).toBe(false);
    });

    it('should exit when boolean value is invalid', () => {
      expect(() => loadConfig(validEnv({ MENU_REGRESSION_ENABLED: 'yes' }))).toThrow('process.exit called');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('MENU_REGRESSION_ENABLED')
      );
    });
  });

  describe('Custom values', () => {
    it('should parse custom accepted formats', () => {
      const config = loadConfig(validEnv({ UPLOAD_ACCEPTED_FORMATS: 'png,gif,bmp' }));
      expect(config.upload.acceptedFormats).toEqual(['png', 'gif', 'bmp']);
    });

    it('should trim and lowercase format entries', () => {
      const config = loadConfig(validEnv({ UPLOAD_ACCEPTED_FORMATS: ' PNG , JPG , WebP ' }));
      expect(config.upload.acceptedFormats).toEqual(['png', 'jpg', 'webp']);
    });

    it('should parse custom storage paths', () => {
      const config = loadConfig(validEnv({
        UPLOAD_STORAGE_PATH: '/var/uploads',
        HISTORY_STORAGE_PATH: '/var/history',
      }));
      expect(config.upload.storagePath).toBe('/var/uploads');
      expect(config.history.storagePath).toBe('/var/history');
    });

    it('should parse custom timeout values', () => {
      const config = loadConfig(validEnv({
        VISION_TIMEOUT_MS: '60000',
        REPORT_TIMEOUT_MS: '45000',
        HYBRID_ANALYSIS_TIMEOUT_MS: '90000',
      }));
      expect(config.vision.timeoutMs).toBe(60000);
      expect(config.report.timeoutMs).toBe(45000);
      expect(config.hybrid.analysisTimeoutMs).toBe(90000);
    });
  });

  describe('Frozen config object', () => {
    it('should return a frozen object', () => {
      const config = loadConfig(validEnv());
      expect(Object.isFrozen(config)).toBe(true);
    });
  });
});
