# Design Document: Visual QA Automation

## Overview

The Visual QA Automation system is a tool-agnostic visual comparison and reporting platform for QA teams. It provides two primary workflows:

1. **Current Sprint (New Feature)**: Evaluates a single screenshot against a 6-item visual quality checklist using Jina's vision model.
2. **Regression (Existing Feature)**: Compares baseline and current screenshots using pixel-level diff (Resemble.js), text-extraction diff (Jina + deterministic diff), or both (hybrid mode).

All findings are scored for severity (1–5) via the Groq API and compiled into self-contained, downloadable HTML reports. The system uses manual image upload — no browser automation — and is fully configurable through a single `.env` file.

**Key Design Decisions:**
- **API-first architecture**: Backend exposes RESTful endpoints; the React frontend consumes them. This enables future CLI/CI integrations.
- **Deterministic + LLM hybrid**: Pixel comparison and text diff are deterministic (reproducible); vision analysis and severity scoring leverage LLMs for intelligence.
- **Provider abstraction**: An abstract LLM interface with adapters for Jina and Groq isolates business logic from provider specifics.
- **Local-first persistence**: JSON file storage for history avoids database dependencies, keeping the system simple to set up.

## Architecture

```mermaid
graph TB
    subgraph Frontend["Frontend (React + TypeScript SPA)"]
        UI[UI Components]
        CTX[Context + useReducer State]
        API_CLIENT[API Client]
    end

    subgraph Backend["Backend (Node.js + Express)"]
        ROUTER[Express Router /api/v1/]
        MW[Middleware Layer]
        
        subgraph Services
            UPLOAD[Upload_Service]
            VISION[Vision_Service]
            PIXEL[Pixel_Comparator]
            TEXT_EXT[Text_Extractor]
            DIFF[Diff_Engine]
            REPORT_SVC[Report_Service]
            REPORT_GEN[Report_Generator]
            HISTORY[History_Store]
        end
        
        subgraph Adapters["LLM Adapters"]
            LLM_IF[LLM Interface]
            JINA_ADAPTER[Jina Adapter]
            GROQ_ADAPTER[Groq Adapter]
        end
    end

    subgraph External["External Services"]
        JINA_API[Jina Vision API]
        GROQ_API[Groq API]
    end

    subgraph Storage["Local Storage"]
        FS_UPLOADS[/uploads/]
        FS_HISTORY[/history/]
    end

    UI --> CTX
    CTX --> API_CLIENT
    API_CLIENT -->|HTTP| ROUTER
    ROUTER --> MW
    MW --> UPLOAD
    MW --> VISION
    MW --> PIXEL
    MW --> TEXT_EXT
    MW --> REPORT_SVC

    UPLOAD --> FS_UPLOADS
    VISION --> JINA_ADAPTER
    TEXT_EXT --> JINA_ADAPTER
    REPORT_SVC --> GROQ_ADAPTER
    JINA_ADAPTER --> LLM_IF
    GROQ_ADAPTER --> LLM_IF
    JINA_ADAPTER --> JINA_API
    GROQ_ADAPTER --> GROQ_API
    TEXT_EXT --> DIFF
    REPORT_SVC --> REPORT_GEN
    HISTORY --> FS_HISTORY
```

**Request Flow — Current Sprint:**
1. User uploads image → `Upload_Service` validates & stores
2. User triggers analysis → `Vision_Service` sends image to Jina → returns 6-item findings
3. Findings sent to `Report_Service` → Groq scores severity → `Report_Generator` produces HTML
4. `History_Store` persists metadata

**Request Flow — Regression (Hybrid):**
1. User uploads baseline + current → `Upload_Service` validates & stores both
2. User triggers regression → `Pixel_Comparator` and `Text_Extractor` run concurrently
3. `Text_Extractor` calls Jina for OCR → `Diff_Engine` computes text diff
4. Combined findings sent to `Report_Service` → severity scoring → HTML report
5. `History_Store` persists metadata

## Components and Interfaces

### Upload_Service

**Responsibility:** Receives, validates, and persists uploaded images.

**Technology:** Multer middleware for multipart/form-data parsing, with custom storage configuration.

```typescript
interface UploadResult {
  fileId: string;          // UUID v4
  originalName: string;
  size: number;            // bytes
  format: string;          // MIME type
  storedPath: string;      // relative path on disk
  uploadedAt: string;      // ISO 8601
}

interface UploadService {
  handleUpload(file: Express.Multer.File): Promise<UploadResult>;
  getFile(fileId: string): Promise<StoredFile | null>;
}
```

**Validation Rules:**
- Max size: configurable via `UPLOAD_MAX_SIZE_MB` (default 5MB)
- Accepted formats: configurable via `UPLOAD_ACCEPTED_FORMATS` (default: png, jpg, jpeg, webp)
- Empty/missing file: rejected with 400
- Unique filenames: UUID-based to prevent collisions

### Vision_Service

**Responsibility:** Sends images to the Jina vision model for structured analysis against the 6-item checklist.

```typescript
interface VisionFinding {
  category: ChecklistCategory;
  status: 'pass' | 'fail';
  issues: VisionIssue[];
}

interface VisionIssue {
  description: string;
  location: string;
}

type ChecklistCategory = 
  | 'layout' 
  | 'alignment' 
  | 'text_readability' 
  | 'spacing' 
  | 'colour_contrast' 
  | 'missing_extra_elements';

interface VisionService {
  analyzeImage(imageBuffer: Buffer, imagePath: string): Promise<VisionFinding[]>;
  extractText(imageBuffer: Buffer, imagePath: string): Promise<string>;
}
```

**Design Rationale:** The `VisionService` serves dual purposes — checklist analysis and text extraction — both via the Jina vision model. This consolidates vision-related API calls through a single adapter.

### Pixel_Comparator

**Responsibility:** Deterministic pixel-level image comparison using Resemble.js.

```typescript
interface PixelComparisonResult {
  diffImagePath: string;        // stored diff image path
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

interface PixelComparator {
  compare(baselinePath: string, currentPath: string): Promise<PixelComparisonResult>;
}
```

**Design Rationale:** Resemble.js provides deterministic comparison without LLM involvement. The threshold (`PIXEL_DIFF_THRESHOLD`) determines pass/fail but the raw mismatch percentage is always reported.

### Text_Extractor

**Responsibility:** Uses the Vision_Service to extract text from images for diff comparison.

```typescript
interface TextExtractionResult {
  baselineText: string;
  currentText: string;
}

interface TextExtractor {
  extractFromPair(baselinePath: string, currentPath: string): Promise<TextExtractionResult>;
}
```

### Diff_Engine

**Responsibility:** Deterministic text diff operations.

```typescript
interface DiffLine {
  type: 'added' | 'removed' | 'unchanged' | 'modified';
  lineNumber: number;
  content: string;
}

interface DiffSummary {
  totalAdded: number;
  totalRemoved: number;
  totalModified: number;
}

interface DiffResult {
  lines: DiffLine[];
  summary: DiffSummary;
}

interface DiffEngine {
  computeDiff(baselineText: string, currentText: string): DiffResult;
}
```

**Technology:** The `diff` npm library for line-by-line text comparison — pure, deterministic, no LLM.

### Report_Service

**Responsibility:** Sends findings to Groq for severity scoring and recommendation generation.

```typescript
interface ScoredFinding {
  category: string;
  description: string;
  location: string;
  severityScore: number;       // 1–5, clamped
  severityLabel: string;       // Info | Low | Medium | High | Critical
  justification: string;
  recommendation: string;
}

interface ReportService {
  scoreFindings(findings: AnalysisFindings): Promise<ScoredFinding[]>;
}
```

**Score Clamping:** If the model returns a value outside [1, 5], it is clamped to the nearest bound (Math.min(5, Math.max(1, score))).

### Report_Generator

**Responsibility:** Produces self-contained HTML reports using Handlebars templates.

```typescript
interface ReportData {
  timestamp: string;           // ISO 8601
  mode: AnalysisMode;
  thresholds: ConfigThresholds;
  findings: ScoredFinding[];
  images?: {                   // Regression only
    baseline: string;          // base64
    current: string;           // base64
    diff: string;              // base64
  };
  pixelDiff?: PixelComparisonResult;
  textDiff?: DiffResult;
  recommendations: string[];
}

interface ReportGenerator {
  generate(data: ReportData): Promise<Buffer>;
}
```

**Design Rationale:** Handlebars is used for server-side templating. Reports embed all assets inline (CSS, Chart.js for pie charts, base64-encoded images) ensuring zero external dependencies in the output HTML.

### History_Store

**Responsibility:** Local JSON persistence for comparison metadata.

```typescript
interface HistoryRecord {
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

interface PaginatedHistory {
  records: HistoryRecord[];
  pagination: {
    totalRecords: number;
    totalPages: number;
    currentPage: number;
    pageSize: number;
  };
}

interface HistoryStore {
  append(record: HistoryRecord): Promise<void>;
  list(page: number, pageSize: number): Promise<PaginatedHistory>;
  cleanup(): Promise<void>;   // removes expired records
}
```

**Corruption Handling:** If the JSON file is malformed, rename with `.corrupted` suffix, create a fresh file, and log the error.

### LLM Interface (Abstract)

**Responsibility:** Provider-agnostic contract for LLM operations.

```typescript
interface LLMVisionAdapter {
  analyzeImage(input: VisionInput): Promise<VisionOutput>;
  extractText(input: VisionInput): Promise<TextOutput>;
}

interface LLMTextAdapter {
  generateScoring(input: ScoringInput): Promise<ScoringOutput>;
}

interface LLMError {
  code: string;
  message: string;
  provider: string;
}
```

**Adapters:**
- `JinaAdapter` implements `LLMVisionAdapter` — configured via `VISION_*` env vars
- `GroqAdapter` implements `LLMTextAdapter` — configured via `REPORT_*` env vars

### Frontend State Management

```typescript
type AnalysisMode = 'current-sprint' | 'pixel' | 'text-diff' | 'hybrid';

interface AppState {
  workflow: 'current-sprint' | 'regression' | null;
  analysisMode: AnalysisMode | null;
  uploadedFiles: UploadedFile[];
  analysisStatus: 'idle' | 'uploading' | 'analyzing' | 'generating-report' | 'complete' | 'error';
  results: AnalysisResults | null;
  error: string | null;
  menuConfig: MenuConfig;
}

type Action =
  | { type: 'SELECT_WORKFLOW'; payload: string }
  | { type: 'SELECT_MODE'; payload: AnalysisMode }
  | { type: 'UPLOAD_START' }
  | { type: 'UPLOAD_SUCCESS'; payload: UploadedFile }
  | { type: 'UPLOAD_ERROR'; payload: string }
  | { type: 'ANALYSIS_START' }
  | { type: 'ANALYSIS_SUCCESS'; payload: AnalysisResults }
  | { type: 'ANALYSIS_ERROR'; payload: string }
  | { type: 'RESET' };
```

### API Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/upload` | Upload image (multipart/form-data) |
| POST | `/api/v1/analyze/new-feature` | Trigger Current Sprint analysis |
| POST | `/api/v1/analyze/regression` | Trigger Regression analysis |
| GET | `/api/v1/reports/:id` | Get report metadata |
| GET | `/api/v1/reports/:id/download` | Download HTML report |
| GET | `/api/v1/history` | List history (paginated) |
| GET | `/api/v1/config/menu` | Get menu/mode toggles for frontend |

## Data Models

### Upload Storage

Files stored at `{UPLOAD_STORAGE_PATH}/{uuid}.{ext}` with metadata tracked in memory during the request lifecycle and persisted via history records.

### History JSON Schema

```json
{
  "version": 1,
  "records": [
    {
      "id": "uuid-v4",
      "timestamp": "2024-01-15T10:30:00.000Z",
      "mode": "hybrid",
      "fileReferences": ["uuid1.png", "uuid2.png"],
      "summaryScores": {
        "total": 8,
        "bySeverity": { "1": 2, "2": 1, "3": 3, "4": 1, "5": 1 }
      },
      "reportId": "report-uuid"
    }
  ]
}
```

### Report Metadata

```json
{
  "id": "report-uuid",
  "createdAt": "2024-01-15T10:30:05.000Z",
  "mode": "hybrid",
  "filename": "vqa-report-hybrid-20240115T103005.html",
  "storedPath": "./history/reports/vqa-report-hybrid-20240115T103005.html",
  "findingsCount": 8,
  "severityDistribution": { "1": 2, "2": 1, "3": 3, "4": 1, "5": 1 }
}
```

### Configuration Schema

```typescript
interface AppConfig {
  vision: {
    modelName: string;        // required
    apiKey: string;           // required
    apiUrl: string;           // required
    timeoutMs: number;        // default: 30000
  };
  report: {
    modelName: string;        // required
    apiKey: string;           // required
    apiUrl: string;           // required
    timeoutMs: number;        // default: 30000
  };
  pixel: {
    diffThreshold: number;    // default: 5, range: 0–100
  };
  upload: {
    maxSizeMb: number;        // default: 5, range: 1–50
    acceptedFormats: string[]; // default: ['png','jpg','jpeg','webp']
    storagePath: string;       // default: './uploads'
  };
  menu: {
    currentSprintEnabled: boolean;  // default: true
    regressionEnabled: boolean;     // default: true
  };
  mode: {
    pixelEnabled: boolean;    // default: true
    textEnabled: boolean;     // default: true
    hybridEnabled: boolean;   // default: true
  };
  app: {
    port: number;             // default: 3000, range: 1024–65535
  };
  history: {
    retentionDays: number;    // default: 30, range: 1–365
    storagePath: string;      // default: './history'
  };
  hybrid: {
    analysisTimeoutMs: number; // default: 30000
  };
}
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Upload size validation

*For any* file and any configured maximum size threshold, the Upload_Service SHALL accept the file if and only if file.size <= threshold (in bytes). Files exceeding the threshold SHALL be rejected with a FILE_TOO_LARGE error code.

**Validates: Requirements 1.1, 1.5**

### Property 2: Upload format validation

*For any* file with a given MIME type and any configured list of accepted formats, the Upload_Service SHALL accept the file if and only if its detected format is in the accepted list. Files with unsupported formats SHALL be rejected with an UNSUPPORTED_FORMAT error code.

**Validates: Requirements 1.2, 1.6**

### Property 3: Upload response completeness and uniqueness

*For any* valid image upload, the Upload_Service SHALL return a response containing all required fields (fileId, originalName, size, format, storedPath, uploadedAt) with correct types, AND the fileId SHALL be unique across all uploads (no two uploads produce the same fileId).

**Validates: Requirements 1.3, 1.4**

### Property 4: Filesystem error cleanup

*For any* filesystem write error encountered during upload storage, the Upload_Service SHALL leave zero partial files on disk for that upload attempt. The storage directory SHALL contain no file associated with the failed upload's fileId.

**Validates: Requirements 1.8**

### Property 5: Configuration toggle correctness

*For any* combination of boolean values for menu toggles (MENU_CURRENT_SPRINT_ENABLED, MENU_REGRESSION_ENABLED) and mode toggles (MODE_PIXEL_ENABLED, MODE_TEXT_ENABLED, MODE_HYBRID_ENABLED), the system's reported available workflows and modes SHALL exactly match the set of toggles that are true. If MENU_REGRESSION_ENABLED is true but all three mode toggles are false, regression SHALL be reported as unavailable.

**Validates: Requirements 2.4, 2.5, 2.7**

### Property 6: Vision findings structure

*For any* completed vision analysis, the response SHALL contain exactly six findings (one per checklist category: layout, alignment, text_readability, spacing, colour_contrast, missing_extra_elements), each with a status (pass/fail) and an issues array where every issue has a description and location field.

**Validates: Requirements 3.2, 3.3**

### Property 7: Pixel threshold and rounding

*For any* pixel comparison result with a raw mismatch percentage and any configured threshold, the withinThreshold field SHALL equal (mismatchPercentage <= threshold), AND mismatchPercentage SHALL be rounded to exactly two decimal places.

**Validates: Requirements 4.2, 4.3**

### Property 8: Diff engine determinism and completeness

*For any* two text strings, the Diff_Engine SHALL produce identical output when called multiple times with the same inputs (determinism), AND the diff summary counts (totalAdded, totalRemoved, totalModified) SHALL equal the corresponding counts of diff lines classified as added, removed, and modified respectively.

**Validates: Requirements 5.2, 5.3**

### Property 9: Hybrid response merge correctness

*For any* successful hybrid analysis, the response SHALL contain both a `pixelDiff` section (with diffImagePath, mismatchPercentage, withinThreshold, dimensionAnalysis) and a `textDiff` section (with lines array and summary), AND SHALL include an `executionTimeMs` field that is a non-negative number.

**Validates: Requirements 6.2, 6.5**

### Property 10: Severity score clamping

*For any* numeric score value returned by the Groq model, the Report_Service SHALL output a severity score clamped to the range [1, 5]. Values below 1 become 1, values above 5 become 5, and values within range are preserved as integers.

**Validates: Requirements 7.3**

### Property 11: Findings count preservation

*For any* input findings array sent to the Report_Service for scoring, the output scored findings array SHALL have exactly the same length as the input. No findings are dropped or duplicated, and each scored finding SHALL include a justification string.

**Validates: Requirements 7.4**

### Property 12: Report self-containment

*For any* generated HTML report, the output file SHALL contain zero external resource references — no `src`, `href`, or `url()` attributes pointing to http:// or https:// URLs. All CSS, JavaScript, and images SHALL be embedded inline.

**Validates: Requirements 8.1**

### Property 13: Report content completeness

*For any* report input data, the generated HTML SHALL contain: (a) a summary header with ISO 8601 timestamp, analysis mode, and threshold values; (b) a findings table where each finding's description, category, severity score, and location appear; and (c) a recommendations section containing all provided recommendations.

**Validates: Requirements 8.2, 8.3, 8.6**

### Property 14: Report filename pattern

*For any* generated report with a given mode and timestamp, the Content-Disposition filename SHALL match the pattern `vqa-report-{mode}-{timestamp}.html` where mode is one of (current-sprint, pixel, text-diff, hybrid) and timestamp is a valid ISO 8601 compact string.

**Validates: Requirements 8.9**

### Property 15: Configuration defaults and validation

*For any* set of environment variables where all required variables are present, optional variables that are absent SHALL take their documented default values. For any variable with a numeric constraint (e.g., port 1024–65535, threshold 0–100), values outside the valid range SHALL cause startup failure with an error message identifying the variable name and expected format.

**Validates: Requirements 9.3, 9.4, 9.5**

### Property 16: API response envelope format

*For any* API response from the system, successful responses SHALL match `{ success: true, data: object }` and error responses SHALL match `{ success: false, error: { code: string, message: string, details: object } }` with an appropriate HTTP status code.

**Validates: Requirements 10.3, 10.4**

### Property 17: Request body validation

*For any* API request with missing required fields, invalid field types, or unsupported Content-Type, the system SHALL return HTTP 400 with an error envelope identifying the specific validation failure.

**Validates: Requirements 10.5**

### Property 18: History retention cleanup

*For any* history record with a timestamp and a configured retention period (in days), the record SHALL be retained if (now - record.timestamp) <= retentionDays, and SHALL be removed during the next write operation if expired.

**Validates: Requirements 13.3, 13.4**

### Property 19: History pagination correctness

*For any* set of N history records and pagination parameters (page, pageSize where pageSize <= 100), the response SHALL contain at most pageSize records for the requested page, totalRecords SHALL equal N, totalPages SHALL equal ceil(N / pageSize), and records SHALL be sorted by timestamp descending.

**Validates: Requirements 13.5**

### Property 20: LLM error translation

*For any* error response from either upstream LLM provider (Jina or Groq), the system SHALL translate it into the common error format containing a code, a human-readable message, and the originating provider name.

**Validates: Requirements 12.6**

## Error Handling

### Error Response Strategy

All errors follow the unified envelope format:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description",
    "details": { /* contextual information */ }
  }
}
```

### Error Categories

| Error Code | HTTP Status | Trigger |
|-----------|-------------|---------|
| `NO_FILE_PROVIDED` | 400 | Empty upload request |
| `FILE_TOO_LARGE` | 413 | File exceeds size limit |
| `UNSUPPORTED_FORMAT` | 415 | Invalid file type |
| `STORAGE_ERROR` | 500 | Filesystem write failure |
| `VISION_API_ERROR` | 502 | Jina API returns error |
| `VISION_API_TIMEOUT` | 504 | Jina API exceeds timeout |
| `REPORT_API_ERROR` | 502 | Groq API returns error |
| `REPORT_API_TIMEOUT` | 504 | Groq API exceeds timeout |
| `REPORT_GENERATION_FAILED` | 500 | Template rendering error |
| `NOT_FOUND` | 404 | Non-existent resource |
| `VALIDATION_ERROR` | 400 | Invalid request body |
| `HISTORY_STORAGE_ERROR` | 500 | History file inaccessible |

### Error Handling Principles

1. **No partial state**: Upload failures clean up any partial files. History write failures preserve comparison results in memory.
2. **Graceful degradation in Hybrid mode**: If one analysis fails, return partial results (HTTP 200) rather than failing entirely.
3. **Timeout enforcement**: All external API calls have configurable timeouts. AbortController is used for fetch-based calls.
4. **Error translation**: Provider-specific errors are normalized to the common format before reaching the API layer.
5. **Startup validation**: Missing or invalid config causes immediate, clean exit with descriptive logging — not runtime crashes.
6. **Corruption recovery**: Malformed history JSON is renamed (`.corrupted` suffix) and a fresh file is created.

### Retry Strategy

No automatic retries are implemented for LLM API calls. The rationale:
- Vision analysis and severity scoring are not idempotent in terms of cost (token usage)
- Users can manually retry via the frontend
- Timeout values are configurable to accommodate varying network conditions

## Testing Strategy

### Dual Testing Approach

The system uses both unit tests and property-based tests for comprehensive coverage:

- **Property-based tests** (using [fast-check](https://github.com/dubzzz/fast-check)): Verify universal properties across randomized inputs. Each property test runs a minimum of 100 iterations.
- **Unit tests** (using [Vitest](https://vitest.dev/)): Verify specific examples, edge cases, integration points, and error conditions.
- **Integration tests**: Verify API endpoint behavior with mocked external services.

### Property-Based Testing Configuration

- **Library**: `fast-check` (TypeScript-native, integrates with Vitest)
- **Minimum iterations**: 100 per property
- **Tag format**: `Feature: visual-qa-automation, Property {N}: {title}`

### Test Organization

```
tests/
├── properties/           # Property-based tests
│   ├── upload.prop.ts    # Properties 1–4
│   ├── config.prop.ts    # Properties 5, 15
│   ├── vision.prop.ts    # Property 6
│   ├── pixel.prop.ts     # Property 7
│   ├── diff.prop.ts      # Property 8
│   ├── hybrid.prop.ts    # Property 9
│   ├── scoring.prop.ts   # Properties 10, 11
│   ├── report.prop.ts    # Properties 12, 13, 14
│   ├── api.prop.ts       # Properties 16, 17
│   ├── history.prop.ts   # Properties 18, 19
│   └── adapter.prop.ts   # Property 20
├── unit/                 # Unit tests for specific examples
│   ├── upload.test.ts
│   ├── vision.test.ts
│   ├── pixel.test.ts
│   ├── diff.test.ts
│   ├── report.test.ts
│   ├── history.test.ts
│   └── config.test.ts
├── integration/          # API-level tests with mocked externals
│   ├── api-upload.test.ts
│   ├── api-analyze.test.ts
│   ├── api-reports.test.ts
│   └── api-history.test.ts
└── frontend/             # React component tests
    ├── Menu.test.tsx
    ├── UploadForm.test.tsx
    ├── Results.test.tsx
    └── state.test.ts
```

### Key Testing Decisions

1. **External APIs are always mocked** in unit/property tests. Jina and Groq adapters are tested against mocked HTTP responses.
2. **Resemble.js** is tested with known image pairs for integration tests, but the threshold logic and response formatting are property-tested in isolation.
3. **Diff_Engine** is fully property-testable (pure function, deterministic, no I/O).
4. **Report_Generator** output is property-tested by parsing the generated HTML and checking for required elements.
5. **Frontend** uses React Testing Library for component tests and unit tests for the reducer logic.
6. **Config validation** is fully property-testable (pure function that takes env vars and returns config or error).

### Coverage Targets

- Unit + property tests: >90% line coverage on business logic
- Integration tests: All API endpoints covered with success and error scenarios
- Frontend: All user workflows (Current Sprint, each Regression mode) covered
