# Implementation Plan: Visual QA Automation

## Overview

This plan implements the Visual QA Automation system as a monorepo with a Node.js + Express backend and React + TypeScript frontend. Tasks are ordered to build foundational layers first (configuration, interfaces, upload), then core analysis services, then reporting, frontend, and integration wiring. Property-based tests use fast-check with Vitest. All external APIs (Jina, Groq) are abstracted via adapters.

## Tasks

- [x] 1. Set up project structure, configuration, and core interfaces
  - [x] 1.1 Initialize monorepo with backend and frontend packages
    - Create root `package.json` with workspaces for `backend/` and `frontend/`
    - Initialize `backend/package.json` with Express, dotenv, multer, resemble.js, diff, handlebars, uuid, fast-check, vitest dependencies
    - Initialize `frontend/package.json` with React, TypeScript, Vite, React Testing Library
    - Create `tsconfig.json` files for both packages
    - Create `.env.example` with all required and optional variables documented
    - Create `.gitignore` ignoring node_modules, uploads, history, .env
    - Set `engines` field to Node.js >=18.0.0 and npm >=9.0.0
    - _Requirements: 14.1, 14.2, 14.3, 14.5, 14.6, 9.1_

  - [x] 1.2 Implement environment configuration loader and validator
    - Create `backend/src/config/index.ts` implementing the `AppConfig` interface
    - Load `.env` via dotenv at startup
    - Validate all required variables are present; log error with variable name and exit on failure
    - Validate numeric ranges (port 1024–65535, threshold 0–100, maxSizeMb 1–50, retentionDays 1–365)
    - Apply defaults for optional variables
    - Export frozen config object (no runtime mutation)
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 1.3 Write property tests for configuration validation
    - **Property 15: Configuration defaults and validation**
    - **Validates: Requirements 9.3, 9.4, 9.5**
    - Generate random env variable combinations with fast-check
    - Assert missing required vars cause failure with named error
    - Assert out-of-range values cause failure
    - Assert absent optional vars receive documented defaults

  - [x] 1.4 Define core TypeScript interfaces and types
    - Create `backend/src/types/index.ts` with all shared interfaces: `UploadResult`, `VisionFinding`, `VisionIssue`, `ChecklistCategory`, `PixelComparisonResult`, `DiffLine`, `DiffSummary`, `DiffResult`, `ScoredFinding`, `ReportData`, `HistoryRecord`, `PaginatedHistory`, `LLMError`, `AppConfig`
    - Create `backend/src/types/api.ts` with API envelope types: `SuccessResponse<T>`, `ErrorResponse`, error code union type
    - _Requirements: 10.3, 10.4, 12.1_

  - [x] 1.5 Implement abstract LLM interface and adapter contracts
    - Create `backend/src/adapters/llm-interface.ts` with `LLMVisionAdapter` and `LLMTextAdapter` interfaces
    - Create `backend/src/adapters/jina-adapter.ts` implementing `LLMVisionAdapter` with configurable timeout via AbortController
    - Create `backend/src/adapters/groq-adapter.ts` implementing `LLMTextAdapter` with configurable timeout via AbortController
    - Implement error translation to common `LLMError` format with provider name
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.6, 12.7_

  - [x] 1.6 Write property tests for LLM error translation
    - **Property 20: LLM error translation**
    - **Validates: Requirements 12.6**
    - Generate random error responses and verify translation to common format with code, message, and provider name

- [x] 2. Implement Upload Service and validation
  - [x] 2.1 Implement Upload_Service with Multer integration
    - Create `backend/src/services/upload-service.ts`
    - Configure Multer with disk storage using UUID-based filenames
    - Validate file size against `UPLOAD_MAX_SIZE_MB` config
    - Validate MIME type against `UPLOAD_ACCEPTED_FORMATS` config
    - Return structured `UploadResult` on success
    - Handle empty/missing file with 400 response
    - Clean up partial files on filesystem errors (write to temp, rename on success)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [x] 2.2 Create POST /api/v1/upload endpoint
    - Create `backend/src/routes/upload.ts` with Express router
    - Wire Multer middleware to route
    - Return success envelope with `UploadResult` data
    - Return appropriate error envelopes (400, 413, 415, 500)
    - _Requirements: 10.1, 10.2, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [x] 2.3 Write property tests for upload validation
    - **Property 1: Upload size validation**
    - **Validates: Requirements 1.1, 1.5**
    - Generate random file sizes and thresholds; verify accept/reject decision

  - [x] 2.4 Write property tests for upload format validation
    - **Property 2: Upload format validation**
    - **Validates: Requirements 1.2, 1.6**
    - Generate random MIME types and accepted format lists; verify accept/reject decision

  - [x] 2.5 Write property tests for upload response completeness
    - **Property 3: Upload response completeness and uniqueness**
    - **Validates: Requirements 1.3, 1.4**
    - Generate multiple uploads; verify all fields present and fileIds unique

  - [x] 2.6 Write property tests for filesystem error cleanup
    - **Property 4: Filesystem error cleanup**
    - **Validates: Requirements 1.8**
    - Simulate filesystem write failures; verify no partial files remain

- [x] 3. Checkpoint - Ensure configuration and upload tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement Vision Service and Current Sprint analysis
  - [x] 4.1 Implement Vision_Service
    - Create `backend/src/services/vision-service.ts`
    - Implement `analyzeImage()` method that sends image to Jina via the adapter and parses structured findings for all six checklist categories
    - Implement `extractText()` method for OCR text extraction via the adapter
    - Handle API errors (502) and timeouts (504) with proper error envelopes
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [x] 4.2 Create POST /api/v1/analyze/new-feature endpoint
    - Create `backend/src/routes/analyze.ts` with Express router
    - Accept JSON body with fileId reference
    - Call Vision_Service.analyzeImage() with the uploaded image
    - Return findings array in success envelope
    - _Requirements: 10.2, 3.1, 3.3_

  - [x] 4.3 Write property tests for vision findings structure
    - **Property 6: Vision findings structure**
    - **Validates: Requirements 3.2, 3.3**
    - Mock Jina adapter responses; verify exactly six findings returned with correct structure (category, status, issues with description and location)

- [x] 5. Implement Pixel Comparator and Text Diff services
  - [x] 5.1 Implement Pixel_Comparator with Resemble.js
    - Create `backend/src/services/pixel-comparator.ts`
    - Use Resemble.js for deterministic pixel comparison
    - Return diff image path, mismatch percentage (rounded to 2 decimals), withinThreshold flag, and dimension analysis
    - Store diff image to configured storage path
    - Handle dimension mismatches gracefully
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 5.2 Write property tests for pixel threshold and rounding
    - **Property 7: Pixel threshold and rounding**
    - **Validates: Requirements 4.2, 4.3**
    - Generate random mismatch percentages and thresholds; verify withinThreshold correctness and 2-decimal rounding

  - [x] 5.3 Implement Text_Extractor service
    - Create `backend/src/services/text-extractor.ts`
    - Call Vision_Service.extractText() for both baseline and current images
    - Handle errors from either extraction (502 with identification of failed image)
    - Handle empty text from both images (skip diff)
    - _Requirements: 5.1, 5.5, 5.6_

  - [x] 5.4 Implement Diff_Engine
    - Create `backend/src/services/diff-engine.ts`
    - Use the `diff` npm library for deterministic line-by-line text comparison
    - Return structured `DiffResult` with lines array and summary counts
    - _Requirements: 5.2, 5.3, 5.4_

  - [x] 5.5 Write property tests for Diff_Engine determinism
    - **Property 8: Diff engine determinism and completeness**
    - **Validates: Requirements 5.2, 5.3**
    - Generate random text pairs; run diff twice and assert identical output; verify summary counts match classified line counts

- [x] 6. Implement Hybrid mode and Regression endpoint
  - [x] 6.1 Implement hybrid analysis orchestrator
    - Create `backend/src/services/hybrid-analyzer.ts`
    - Execute Pixel_Comparator and Text_Extractor concurrently using Promise.allSettled
    - Merge successful results into unified response with `pixelDiff` and `textDiff` sections
    - Handle partial failures (one succeeds, one fails) → HTTP 200 with partial flag
    - Handle both failures → HTTP 502
    - Include `executionTimeMs` field measuring wall-clock time
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 6.2 Create POST /api/v1/analyze/regression endpoint
    - Add regression route to `backend/src/routes/analyze.ts`
    - Accept JSON body with baselineFileId, currentFileId, and mode (pixel | text-diff | hybrid)
    - Route to appropriate service based on mode
    - Return results in success envelope
    - _Requirements: 10.2, 4.1, 5.1, 6.1_

  - [x] 6.3 Write property tests for hybrid response merge
    - **Property 9: Hybrid response merge correctness**
    - **Validates: Requirements 6.2, 6.5**
    - Mock both analysis results; verify merged response contains both sections and executionTimeMs is non-negative

- [x] 7. Checkpoint - Ensure analysis services tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement Report Service and HTML Report Generator
  - [x] 8.1 Implement Report_Service with Groq integration
    - Create `backend/src/services/report-service.ts`
    - Send findings to Groq adapter for severity scoring
    - Clamp scores to [1, 5] range
    - Ensure all input findings appear in output (no dropping)
    - Include justification and recommendation for each scored finding
    - Handle API errors (502) and timeouts (504)
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [x] 8.2 Write property tests for severity score clamping
    - **Property 10: Severity score clamping**
    - **Validates: Requirements 7.3**
    - Generate random score values (including out-of-range); verify clamping to [1, 5]

  - [x] 8.3 Write property tests for findings count preservation
    - **Property 11: Findings count preservation**
    - **Validates: Requirements 7.4**
    - Generate random-length findings arrays; verify output length equals input length and all have justification

  - [x] 8.4 Implement Report_Generator with Handlebars templates
    - Create `backend/src/services/report-generator.ts`
    - Create Handlebars template at `backend/src/templates/report.hbs`
    - Embed CSS inline, embed Chart.js inline for pie chart
    - Include summary header (timestamp, mode, thresholds)
    - Include findings table (description, category, severity, location)
    - Include pie chart showing severity distribution
    - Include side-by-side images (base64) for regression mode
    - Include recommendations section
    - Handle zero-findings case with appropriate message
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11_

  - [x] 8.5 Write property tests for report self-containment
    - **Property 12: Report self-containment**
    - **Validates: Requirements 8.1**
    - Generate reports with various data; parse HTML and verify zero external resource references

  - [x] 8.6 Write property tests for report content completeness
    - **Property 13: Report content completeness**
    - **Validates: Requirements 8.2, 8.3, 8.6**
    - Generate reports; parse HTML and verify presence of timestamp, mode, thresholds, findings table entries, and recommendations

  - [x] 8.7 Create report download endpoints
    - Create `backend/src/routes/reports.ts`
    - Implement `GET /api/v1/reports/:id` for report metadata
    - Implement `GET /api/v1/reports/:id/download` with Content-Disposition attachment header and correct filename pattern
    - Store generated reports to filesystem
    - _Requirements: 10.2, 8.9, 8.10_

  - [x] 8.8 Write property tests for report filename pattern
    - **Property 14: Report filename pattern**
    - **Validates: Requirements 8.9**
    - Generate various modes and timestamps; verify filename matches `vqa-report-{mode}-{timestamp}.html` pattern

- [x] 9. Implement History Store and persistence
  - [x] 9.1 Implement History_Store with JSON persistence
    - Create `backend/src/services/history-store.ts`
    - Implement `append()` to add records to JSON file
    - Implement `list()` with pagination (page, pageSize, max 100) sorted by timestamp descending
    - Implement `cleanup()` to remove expired records based on retention days
    - Handle corrupted JSON: rename with `.corrupted` suffix, create fresh file, log error
    - Handle inaccessible storage path with error response
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7_

  - [x] 9.2 Create GET /api/v1/history endpoint
    - Create `backend/src/routes/history.ts`
    - Accept `page` and `pageSize` query parameters with defaults and validation
    - Return paginated history in success envelope
    - _Requirements: 10.2, 13.5_

  - [x] 9.3 Write property tests for history retention cleanup
    - **Property 18: History retention cleanup**
    - **Validates: Requirements 13.3, 13.4**
    - Generate records with various timestamps and retention periods; verify correct records are retained/removed

  - [x] 9.4 Write property tests for history pagination
    - **Property 19: History pagination correctness**
    - **Validates: Requirements 13.5**
    - Generate N records with various page/pageSize values; verify correct page contents, totalRecords, totalPages, and descending sort

- [x] 10. Checkpoint - Ensure reporting and history tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Implement API middleware and response envelope handling
  - [x] 11.1 Implement Express middleware layer
    - Create `backend/src/middleware/error-handler.ts` — global error handler returning standard error envelopes
    - Create `backend/src/middleware/validation.ts` — request body validation (required fields, types, Content-Type)
    - Create `backend/src/middleware/not-found.ts` — 404 handler for unknown routes
    - _Requirements: 10.3, 10.4, 10.5, 10.6_

  - [x] 11.2 Write property tests for API response envelope format
    - **Property 16: API response envelope format**
    - **Validates: Requirements 10.3, 10.4**
    - Generate random success/error responses; verify envelope structure matches spec

  - [x] 11.3 Write property tests for request body validation
    - **Property 17: Request body validation**
    - **Validates: Requirements 10.5**
    - Generate requests with missing fields, invalid types, wrong Content-Type; verify 400 with identifying error

  - [x] 11.4 Wire up Express application entry point
    - Create `backend/src/app.ts` — Express app setup with all routes mounted under `/api/v1/`
    - Create `backend/src/server.ts` — server startup with config validation
    - Add `/api/v1/config/menu` endpoint returning menu/mode toggle state for frontend
    - _Requirements: 10.1, 10.2, 9.1_

- [x] 12. Implement Frontend application
  - [x] 12.1 Set up React application with Vite and routing
    - Configure Vite for React + TypeScript
    - Set up project structure: `src/components/`, `src/context/`, `src/api/`, `src/types/`
    - Create `src/types/index.ts` mirroring backend API types
    - _Requirements: 11.1, 14.3_

  - [x] 12.2 Implement global state management with Context + useReducer
    - Create `src/context/AppContext.tsx` with `AppState` and reducer
    - Implement all action types: SELECT_WORKFLOW, SELECT_MODE, UPLOAD_START/SUCCESS/ERROR, ANALYSIS_START/SUCCESS/ERROR, RESET
    - Create context provider wrapping the app
    - _Requirements: 11.2_

  - [x] 12.3 Implement menu navigation and workflow selection UI
    - Create `src/components/Menu.tsx` rendering "Current Sprint" and "Regression" options
    - Fetch menu config from `/api/v1/config/menu` on mount
    - Visually disable workflows whose toggles are false
    - Redirect disabled routes to main menu
    - _Requirements: 2.1, 2.6, 2.8, 11.3_

  - [x] 12.4 Write property tests for configuration toggle correctness
    - **Property 5: Configuration toggle correctness**
    - **Validates: Requirements 2.4, 2.5, 2.7**
    - Generate random toggle combinations; verify reported available workflows match enabled toggles

  - [x] 12.5 Implement upload forms and client-side validation
    - Create `src/components/UploadForm.tsx` with single-image mode (Current Sprint) and dual-image mode (Regression)
    - Create sub-mode selector for Regression (Pixel-by-Pixel, Text-Extraction Diff, Hybrid)
    - Validate file size (<=5MB) and format (PNG, JPG, JPEG, WebP) before submission
    - Display validation messages on constraint violations
    - _Requirements: 2.2, 2.3, 11.4, 11.8_

  - [x] 12.6 Implement API client and results display
    - Create `src/api/client.ts` with functions for upload, analyze, and report download
    - Create `src/components/Results.tsx` displaying findings grouped by severity, with download button
    - Create `src/components/LoadingIndicator.tsx` showing current phase (uploading, analyzing, generating report)
    - Display error messages on failure with retry capability (preserve form data)
    - _Requirements: 11.5, 11.6, 11.7_

- [x] 13. Integration wiring and end-to-end flow
  - [x] 13.1 Wire full analysis orchestration flows
    - Create `backend/src/orchestrators/current-sprint.ts` — coordinates upload → vision → scoring → report → history
    - Create `backend/src/orchestrators/regression.ts` — coordinates upload → analysis (pixel/text/hybrid) → scoring → report → history
    - Ensure history is persisted after each completed analysis
    - Run cleanup of expired history records on each write
    - _Requirements: 3.1, 4.1, 5.1, 6.1, 7.1, 8.7, 13.1, 13.4_

  - [x] 13.2 Write integration tests for API endpoints
    - Test POST /api/v1/upload with valid and invalid files
    - Test POST /api/v1/analyze/new-feature with mocked Jina/Groq
    - Test POST /api/v1/analyze/regression for all three modes with mocked services
    - Test GET /api/v1/reports/:id and /api/v1/reports/:id/download
    - Test GET /api/v1/history with pagination
    - Test error scenarios (timeouts, API errors, not found)
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 13.3 Create README and npm scripts
    - Write README.md with setup instructions for macOS, Windows, and Linux
    - Document required: Node.js >=18, npm >=9, terminal
    - Add `build`, `start`, `test`, `dev` scripts to both backend and frontend package.json
    - Add root-level scripts that run both packages
    - _Requirements: 14.1, 14.2, 14.3, 14.4_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- All external API calls (Jina, Groq) are mocked in tests
- The system uses TypeScript throughout (backend and frontend)
- fast-check is the property-based testing library; Vitest is the test runner

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.4"] },
    { "id": 2, "tasks": ["1.3", "1.5"] },
    { "id": 3, "tasks": ["1.6", "2.1"] },
    { "id": 4, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6"] },
    { "id": 5, "tasks": ["4.1", "5.1", "5.4"] },
    { "id": 6, "tasks": ["4.2", "4.3", "5.2", "5.3", "5.5"] },
    { "id": 7, "tasks": ["6.1"] },
    { "id": 8, "tasks": ["6.2", "6.3"] },
    { "id": 9, "tasks": ["8.1"] },
    { "id": 10, "tasks": ["8.2", "8.3", "8.4"] },
    { "id": 11, "tasks": ["8.5", "8.6", "8.7"] },
    { "id": 12, "tasks": ["8.8", "9.1"] },
    { "id": 13, "tasks": ["9.2", "9.3", "9.4"] },
    { "id": 14, "tasks": ["11.1"] },
    { "id": 15, "tasks": ["11.2", "11.3", "11.4"] },
    { "id": 16, "tasks": ["12.1"] },
    { "id": 17, "tasks": ["12.2"] },
    { "id": 18, "tasks": ["12.3", "12.5"] },
    { "id": 19, "tasks": ["12.4", "12.6"] },
    { "id": 20, "tasks": ["13.1"] },
    { "id": 21, "tasks": ["13.2", "13.3"] }
  ]
}
```
