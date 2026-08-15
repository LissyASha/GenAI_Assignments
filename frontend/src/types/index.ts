/**
 * Frontend TypeScript types mirroring the backend API types.
 *
 * Requirements: 11.1, 14.3
 */

// ─── Upload Types ────────────────────────────────────────────────────────────

export interface UploadResult {
  fileId: string;
  originalName: string;
  size: number;
  format: string;
  storedPath: string;
  uploadedAt: string;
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
  mismatchPercentage: number;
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
  severityScore: number;
  severityLabel: string;
  justification: string;
  recommendation: string;
}

export type AnalysisMode = 'current-sprint' | 'pixel' | 'text-diff' | 'hybrid';

export interface ReportData {
  timestamp: string;
  mode: AnalysisMode;
  thresholds: {
    pixelDiffThreshold: number;
    severityScale: string;
  };
  findings: ScoredFinding[];
  images?: {
    baseline: string;
    current: string;
    diff: string;
  };
  pixelDiff?: PixelComparisonResult;
  textDiff?: DiffResult;
  recommendations: string[];
}

// ─── History Types ───────────────────────────────────────────────────────────

export interface HistoryRecord {
  id: string;
  timestamp: string;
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

// ─── Menu / Config Types ─────────────────────────────────────────────────────

export interface MenuConfig {
  currentSprintEnabled: boolean;
  regressionEnabled: boolean;
  modes: {
    pixelEnabled: boolean;
    textEnabled: boolean;
    hybridEnabled: boolean;
  };
}

// ─── App State Types ─────────────────────────────────────────────────────────

export interface UploadedFile {
  fileId: string;
  originalName: string;
  size: number;
  format: string;
}

export interface AnalysisResults {
  findings: ScoredFinding[];
  reportId: string;
  pixelDiff?: PixelComparisonResult;
  textDiff?: DiffResult;
  images?: {
    baseline: string;
    current: string;
    diff: string;
  };
}

export interface AppState {
  workflow: 'current-sprint' | 'regression' | null;
  analysisMode: AnalysisMode | null;
  uploadedFiles: UploadedFile[];
  analysisStatus: 'idle' | 'uploading' | 'analyzing' | 'generating-report' | 'complete' | 'error';
  results: AnalysisResults | null;
  error: string | null;
  menuConfig: MenuConfig;
}

export type AppAction =
  | { type: 'SELECT_WORKFLOW'; payload: 'current-sprint' | 'regression' }
  | { type: 'SELECT_MODE'; payload: AnalysisMode }
  | { type: 'SET_MENU_CONFIG'; payload: MenuConfig }
  | { type: 'UPLOAD_START' }
  | { type: 'UPLOAD_SUCCESS'; payload: UploadedFile }
  | { type: 'UPLOAD_ERROR'; payload: string }
  | { type: 'ANALYSIS_START' }
  | { type: 'ANALYSIS_SUCCESS'; payload: AnalysisResults }
  | { type: 'ANALYSIS_ERROR'; payload: string }
  | { type: 'RESET' };

// ─── API Response Types ──────────────────────────────────────────────────────

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}

export type ApiResponse<T> = SuccessResponse<T> | ErrorResponse;
