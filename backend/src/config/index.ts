import dotenv from 'dotenv';
import path from 'path';

/**
 * Application configuration interface.
 * All values are sourced exclusively from the .env file.
 */
export interface AppConfig {
  vision: {
    modelName: string;
    apiKey: string;
    apiUrl: string;
    timeoutMs: number;
  };
  report: {
    modelName: string;
    apiKey: string;
    apiUrl: string;
    timeoutMs: number;
  };
  pixel: {
    diffThreshold: number;
  };
  upload: {
    maxSizeMb: number;
    acceptedFormats: string[];
    storagePath: string;
  };
  menu: {
    currentSprintEnabled: boolean;
    regressionEnabled: boolean;
  };
  mode: {
    pixelEnabled: boolean;
    textEnabled: boolean;
    hybridEnabled: boolean;
  };
  app: {
    port: number;
  };
  history: {
    retentionDays: number;
    storagePath: string;
  };
  hybrid: {
    analysisTimeoutMs: number;
  };
}

/**
 * Describes a required environment variable.
 */
interface RequiredVar {
  name: string;
  purpose: string;
}

/**
 * Describes a numeric environment variable with a valid range.
 */
interface NumericRangeVar {
  name: string;
  min: number;
  max: number;
  default: number;
}

const REQUIRED_VARS: RequiredVar[] = [
  { name: 'VISION_MODEL_NAME', purpose: 'Jina vision model identifier for image analysis' },
  { name: 'VISION_API_KEY', purpose: 'API key for authenticating with the Jina vision API' },
  { name: 'VISION_API_URL', purpose: 'Base URL for the Jina vision API endpoint' },
  { name: 'REPORT_MODEL_NAME', purpose: 'Groq model identifier for report generation' },
  { name: 'REPORT_API_KEY', purpose: 'API key for authenticating with the Groq API' },
  { name: 'REPORT_API_URL', purpose: 'Base URL for the Groq API endpoint' },
];

const NUMERIC_RANGE_VARS: NumericRangeVar[] = [
  { name: 'APP_PORT', min: 1024, max: 65535, default: 3000 },
  { name: 'PIXEL_DIFF_THRESHOLD', min: 0, max: 100, default: 5 },
  { name: 'UPLOAD_MAX_SIZE_MB', min: 1, max: 50, default: 5 },
  { name: 'HISTORY_RETENTION_DAYS', min: 1, max: 365, default: 30 },
];

/**
 * Validates that all required environment variables are present.
 * Logs an error and exits if any are missing.
 */
function validateRequired(env: Record<string, string | undefined>): void {
  for (const { name, purpose } of REQUIRED_VARS) {
    const value = env[name];
    if (value === undefined || value.trim() === '') {
      console.error(
        `Configuration error: Required environment variable "${name}" is missing. ` +
        `Purpose: ${purpose}. Please set it in the .env file.`
      );
      process.exit(1);
    }
  }
}

/**
 * Parses and validates a numeric environment variable within a given range.
 * Returns the parsed number or the default if the variable is not set.
 * Logs error and exits if the value is invalid or out of range.
 */
function parseNumericInRange(
  env: Record<string, string | undefined>,
  name: string,
  min: number,
  max: number,
  defaultValue: number
): number {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const parsed = Number(raw);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    console.error(
      `Configuration error: Variable "${name}" has invalid value "${raw}". ` +
      `Expected an integer in the range ${min}–${max}.`
    );
    process.exit(1);
  }

  if (parsed < min || parsed > max) {
    console.error(
      `Configuration error: Variable "${name}" has value "${raw}" which is out of range. ` +
      `Expected an integer between ${min} and ${max} (inclusive).`
    );
    process.exit(1);
  }

  return parsed;
}

/**
 * Parses a boolean environment variable.
 * Returns the default if not set.
 * Logs error and exits if the value is not a valid boolean string.
 */
function parseBoolean(
  env: Record<string, string | undefined>,
  name: string,
  defaultValue: boolean
): boolean {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const lower = raw.trim().toLowerCase();

  if (lower === 'true') return true;
  if (lower === 'false') return false;

  console.error(
    `Configuration error: Variable "${name}" has invalid value "${raw}". ` +
    `Expected "true" or "false".`
  );
  process.exit(1);
}

/**
 * Parses a positive integer timeout value from an env variable.
 * Returns the default if not set. Exits on invalid values.
 */
function parseTimeoutMs(
  env: Record<string, string | undefined>,
  name: string,
  defaultValue: number
): number {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const parsed = Number(raw);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    console.error(
      `Configuration error: Variable "${name}" has invalid value "${raw}". ` +
      `Expected a positive integer (milliseconds).`
    );
    process.exit(1);
  }

  return parsed;
}

/**
 * Parses a comma-separated list of formats from an env variable.
 * Returns the default if not set.
 */
function parseFormats(
  env: Record<string, string | undefined>,
  name: string,
  defaultValue: string[]
): string[] {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  return raw.split(',').map((f) => f.trim().toLowerCase()).filter((f) => f.length > 0);
}

/**
 * Parses a string environment variable with a default fallback.
 */
function parseString(
  env: Record<string, string | undefined>,
  name: string,
  defaultValue: string
): string {
  const raw = env[name];

  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  return raw.trim();
}

/**
 * Loads and validates configuration from .env file.
 * This function is exported for testing purposes.
 * In production, use the default exported `config` object.
 */
export function loadConfig(env?: Record<string, string | undefined>): AppConfig {
  const source = env ?? process.env;

  // Validate required variables
  validateRequired(source);

  // Parse numeric range variables
  const port = parseNumericInRange(source, 'APP_PORT', 1024, 65535, 3000);
  const diffThreshold = parseNumericInRange(source, 'PIXEL_DIFF_THRESHOLD', 0, 100, 5);
  const maxSizeMb = parseNumericInRange(source, 'UPLOAD_MAX_SIZE_MB', 1, 50, 5);
  const retentionDays = parseNumericInRange(source, 'HISTORY_RETENTION_DAYS', 1, 365, 30);

  // Parse timeout values
  const visionTimeoutMs = parseTimeoutMs(source, 'VISION_TIMEOUT_MS', 30000);
  const reportTimeoutMs = parseTimeoutMs(source, 'REPORT_TIMEOUT_MS', 30000);
  const hybridTimeoutMs = parseTimeoutMs(source, 'HYBRID_ANALYSIS_TIMEOUT_MS', 30000);

  // Parse boolean toggles
  const currentSprintEnabled = parseBoolean(source, 'MENU_CURRENT_SPRINT_ENABLED', true);
  const regressionEnabled = parseBoolean(source, 'MENU_REGRESSION_ENABLED', true);
  const pixelEnabled = parseBoolean(source, 'MODE_PIXEL_ENABLED', true);
  const textEnabled = parseBoolean(source, 'MODE_TEXT_ENABLED', true);
  const hybridEnabled = parseBoolean(source, 'MODE_HYBRID_ENABLED', true);

  // Parse string/list values
  const acceptedFormats = parseFormats(source, 'UPLOAD_ACCEPTED_FORMATS', ['png', 'jpg', 'jpeg', 'webp']);
  const uploadStoragePath = parseString(source, 'UPLOAD_STORAGE_PATH', './uploads');
  const historyStoragePath = parseString(source, 'HISTORY_STORAGE_PATH', './history');

  const appConfig: AppConfig = {
    vision: {
      modelName: source['VISION_MODEL_NAME']!.trim(),
      apiKey: source['VISION_API_KEY']!.trim(),
      apiUrl: source['VISION_API_URL']!.trim(),
      timeoutMs: visionTimeoutMs,
    },
    report: {
      modelName: source['REPORT_MODEL_NAME']!.trim(),
      apiKey: source['REPORT_API_KEY']!.trim(),
      apiUrl: source['REPORT_API_URL']!.trim(),
      timeoutMs: reportTimeoutMs,
    },
    pixel: {
      diffThreshold,
    },
    upload: {
      maxSizeMb,
      acceptedFormats,
      storagePath: uploadStoragePath,
    },
    menu: {
      currentSprintEnabled,
      regressionEnabled,
    },
    mode: {
      pixelEnabled,
      textEnabled,
      hybridEnabled,
    },
    app: {
      port,
    },
    history: {
      retentionDays,
      storagePath: historyStoragePath,
    },
    hybrid: {
      analysisTimeoutMs: hybridTimeoutMs,
    },
  };

  return Object.freeze(appConfig) as AppConfig;
}

/**
 * Initializes dotenv and loads configuration.
 * Called once when the module is first imported in production.
 */
function initConfig(): AppConfig {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  return loadConfig();
}

// Only auto-load in non-test environments.
// In tests, use loadConfig() directly with a custom env object.
let config: AppConfig;

if (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test') {
  config = initConfig();
}

export { config };
export default config;
