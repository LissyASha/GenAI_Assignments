/**
 * Core TypeScript interfaces and types for the Visual QA Automation system.
 *
 * Requirements: 10.3, 10.4, 12.1
 */

// ─── Upload Types ────────────────────────────────────────────────────────────

export interface UploadResult {
  fileId: string;          // UUID v4
  originalName: string;
  size: number;            // bytes
  format: string;          // MIME type
  storedPath: string;      // relative path on disk
  uploadedAt: string;      // ISO 8601
}

// ─── Vision Types ────────────────────────────────────────────────────────────

export type ChecklistCategory =
  | 'layout'
  | 'alignment'
  | 'text_readability'
  | 'spacing'
  | 'colour_contrast'
  | 'missing_extra_elements';

export interface VisionIssue {
  description: string;
  location: string;
}

export interface VisionFinding {
  category: ChecklistCategory;
  status: 'pass' | 'fail';
  issues: VisionIssue[];
}

// ─── Pixel Comparison Types ──────────────────────────────────────────────────

export interface PixelComparisonResult {
  diffImagePath: string;
  mismatchPercentage: number;   // rounded to 2 decimal places
  withinThreshold: boolean;
  dimensionAnalysis: {
    baselineWidth: number;
    baselineHeight: number;
    currentWidth: number;
    currentHeight: number;
    dimensionsMatch: boolean;
  };
}

// ─── Diff Types ──────────────────────────────────────────────────────────────

export interface DiffLine {
  type: 'added' | 'removed' | 'unchanged' | 'modified';
  lineNumber: number;
  content: string;
}

export interface DiffSummary {
  totalAdded: number;
  totalRemoved: number;
  totalModified: number;
}

export interface DiffResult {
  lines: DiffLine[];
  summary: DiffSummary;
}

// ─── Report Types ────────────────────────────────────────────────────────────

export interface ScoredFinding {
  category: string;
  description: string;
  location: string;
  severityScore: number;       // 1–5
  severityLabel: string;       // Info | Low | Medium | High | Critical
  justification: string;
  recommendation: string;
}

export type AnalysisMode = 'current-sprint' | 'pixel' | 'text-diff' | 'hybrid';

export interface ReportData {
  timestamp: string;           // ISO 8601
  mode: AnalysisMode;
  thresholds: {
    pixelDiffThreshold: number;
    severityScale: string;
  };
  findings: ScoredFinding[];
  images?: {
    baseline: string;          // base64
    current: string;           // base64
    diff: string;              // base64
  };
  pixelDiff?: PixelComparisonResult;
  textDiff?: DiffResult;
  recommendations: string[];
}

// ─── History Types ───────────────────────────────────────────────────────────

export interface HistoryRecord {
  id: string;                  // UUID v4
  timestamp: string;           // ISO 8601
  mode: AnalysisMode;
  fileReferences: string[];
  summaryScores: {
    total: number;
    bySeverity: Record<number, number>;
  };
  reportId: string;
}

export interface PaginatedHistory {
  records: HistoryRecord[];
  pagination: {
    totalRecords: number;
    totalPages: number;
    currentPage: number;
    pageSize: number;
  };
}

// ─── LLM Error ───────────────────────────────────────────────────────────────

export interface LLMError {
  code: string;
  message: string;
  provider: string;
}

// ─── Application Configuration ───────────────────────────────────────────────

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
