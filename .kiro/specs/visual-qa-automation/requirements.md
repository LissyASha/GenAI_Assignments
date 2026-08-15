# Requirements Document

## Introduction

Visual QA Automation is a tool-agnostic visual comparison and reporting system for QA teams. It provides two primary workflows: evaluating new feature screenshots against a vision-based checklist, and performing regression comparisons between baseline and current screenshots. The system uses a manual image upload approach (no browser automation), leverages Jina for vision analysis and Groq for severity-scored reporting, and produces comprehensive downloadable HTML reports. The architecture follows an API-first approach with a React + TypeScript frontend and Node.js + Express backend.

## Glossary

- **VQA_System**: The Visual QA Automation system as a whole, encompassing backend API, frontend UI, and integrations
- **Upload_Service**: The backend component responsible for receiving, validating, and storing uploaded images
- **Vision_Service**: The backend service that integrates with the Jina API for vision-based image analysis (layout, alignment, text, spacing, colour, missing/extra elements)
- **Pixel_Comparator**: The backend component that uses Resemble.js for deterministic pixel-by-pixel image comparison
- **Text_Extractor**: The backend component that uses the Vision_Service to extract text from images for diff comparison
- **Diff_Engine**: The backend component that performs deterministic text diff operations on extracted text
- **Report_Service**: The backend component that integrates with the Groq API for severity scoring and report generation
- **Report_Generator**: The backend component that produces self-contained downloadable HTML reports with tables, pie charts, image comparisons, and recommendations
- **History_Store**: The local JSON-file-based persistence layer that stores comparison metadata and reports
- **Baseline_Image**: The reference screenshot representing the expected correct state of a feature/page
- **Current_Image**: The newly captured screenshot to be compared against a baseline or evaluated standalone
- **Severity_Score**: A numeric value on a 1–5 scale (1=Info, 2=Low, 3=Medium, 4=High, 5=Critical) assigned to each finding
- **Checklist_Item**: One of six evaluation categories used by the Vision_Service: layout, alignment, text readability, spacing, colour contrast, missing/extra elements
- **Comparison_Mode**: The selected analysis type for regression testing: pixel-by-pixel, text-extraction diff, or hybrid

## Requirements

### Requirement 1: Image Upload and Validation

**User Story:** As a QA engineer, I want to manually upload images for analysis, so that I can evaluate screenshots without requiring browser automation.

#### Acceptance Criteria

1. WHEN a user uploads an image, THE Upload_Service SHALL validate that the file size does not exceed the configured maximum (default 5MB, configurable via `UPLOAD_MAX_SIZE_MB` in `.env`)
2. WHEN a user uploads an image, THE Upload_Service SHALL validate that the file format is one of the configured accepted formats (default: PNG, JPG, JPEG, WebP, configurable via `UPLOAD_ACCEPTED_FORMATS` in `.env`)
3. WHEN a valid image is uploaded, THE Upload_Service SHALL store the file to the local filesystem at the path configured via `UPLOAD_STORAGE_PATH` in `.env` using a unique filename that prevents collisions with previously stored files
4. WHEN a valid image is uploaded, THE Upload_Service SHALL return an HTTP 200 response with JSON envelope `{ success: true, data: { fileId, originalName, size, format, storedPath, uploadedAt } }` where fileId is the unique stored file identifier, size is in bytes, format is the detected MIME type, and uploadedAt is an ISO 8601 timestamp
5. IF an uploaded file exceeds the maximum size, THEN THE Upload_Service SHALL return an HTTP 413 response with error envelope `{ success: false, error: { code: "FILE_TOO_LARGE", message, details } }`
6. IF an uploaded file has an unsupported format, THEN THE Upload_Service SHALL return an HTTP 415 response with error envelope `{ success: false, error: { code: "UNSUPPORTED_FORMAT", message, details } }`
7. IF the upload request contains no file or the file body is empty (zero bytes), THEN THE Upload_Service SHALL return an HTTP 400 response with error envelope `{ success: false, error: { code: "NO_FILE_PROVIDED", message, details } }`
8. IF the file cannot be written to the configured storage path due to a filesystem error, THEN THE Upload_Service SHALL return an HTTP 500 response with error envelope `{ success: false, error: { code: "STORAGE_ERROR", message, details } }` and SHALL NOT leave partial files on disk

### Requirement 2: Menu Navigation and Workflow Selection

**User Story:** As a QA engineer, I want to choose between "Current Sprint" and "Regression" workflows, so that I can apply the appropriate analysis mode to my screenshots.

#### Acceptance Criteria

1. THE VQA_System SHALL present two top-level menu options: "Current Sprint" (for New Feature/Page) and "Regression" (for Existing Feature/Page)
2. WHEN the user selects "Current Sprint", THE VQA_System SHALL render a single image upload form and, upon successful upload, proceed to Vision-LLM-only analysis
3. WHEN the user selects "Regression", THE VQA_System SHALL render an upload form for two images (Baseline_Image and Current_Image) and present a sub-mode selector with three options: "Pixel-by-Pixel", "Text-Extraction Diff", and "Hybrid"
4. THE VQA_System SHALL enable or disable each top-level menu option via `.env` configuration (`MENU_CURRENT_SPRINT_ENABLED`, `MENU_REGRESSION_ENABLED`), defaulting to `true` if the variable is not set
5. THE VQA_System SHALL enable or disable each regression sub-mode via `.env` configuration (`MODE_PIXEL_ENABLED`, `MODE_TEXT_ENABLED`, `MODE_HYBRID_ENABLED`), defaulting to `true` if the variable is not set
6. WHEN a top-level menu option is disabled via `.env`, THE VQA_System SHALL hide that option from the menu and SHALL NOT render its associated workflow
7. IF `MENU_REGRESSION_ENABLED` is `true` but all three sub-mode toggles (`MODE_PIXEL_ENABLED`, `MODE_TEXT_ENABLED`, `MODE_HYBRID_ENABLED`) are `false`, THEN THE VQA_System SHALL hide the "Regression" menu option and log a warning message indicating no regression sub-modes are available
8. IF the user navigates directly to a disabled workflow route, THEN THE VQA_System SHALL redirect the user to the main menu

### Requirement 3: New Feature Vision Analysis (Current Sprint)

**User Story:** As a QA engineer, I want to analyze a single screenshot of a new feature against a visual quality checklist, so that I can identify layout, alignment, text, spacing, colour, and element issues without a baseline.

#### Acceptance Criteria

1. WHEN a "Current Sprint" analysis is triggered with a valid image, THE Vision_Service SHALL send the image to the Jina vision model configured via `VISION_MODEL_NAME` and `VISION_API_KEY` in `.env` and await a response within the timeout configured via `VISION_TIMEOUT_MS` in `.env` (default: 30000 milliseconds)
2. THE Vision_Service SHALL evaluate the image against exactly six Checklist_Items: layout, alignment, text readability, spacing, colour contrast, and missing/extra elements
3. WHEN the Vision_Service completes analysis, THE VQA_System SHALL return a response containing a findings array for each of the six Checklist_Items, where each finding includes: the checklist category name, a status indicator (pass or fail), a list of issues (which may be empty if no issues are detected), and for each issue an issue description and a location description identifying the affected region or element
4. THE Vision_Service SHALL use the API endpoint configured via `VISION_API_URL` in `.env`
5. IF the Jina vision API returns an error, THEN THE Vision_Service SHALL return an HTTP 502 response with error envelope `{ success: false, error: { code: "VISION_API_ERROR", message, details } }` containing the upstream error details
6. IF the Jina vision API does not respond within the configured `VISION_TIMEOUT_MS` duration, THEN THE Vision_Service SHALL abort the request and return an HTTP 504 response with error envelope `{ success: false, error: { code: "VISION_API_TIMEOUT", message, details } }`

### Requirement 4: Pixel-by-Pixel Regression Comparison

**User Story:** As a QA engineer, I want to perform a deterministic pixel-level comparison between a baseline and current screenshot, so that I can detect exact visual differences.

#### Acceptance Criteria

1. WHEN "Pixel-by-Pixel" mode is selected with valid Baseline_Image and Current_Image, THE Pixel_Comparator SHALL perform comparison using the Resemble.js library
2. THE Pixel_Comparator SHALL use the mismatch threshold configured via `PIXEL_DIFF_THRESHOLD` in `.env` (default: 5%, valid range: 0% to 100% inclusive) to determine whether the overall comparison result is within acceptable tolerance
3. WHEN comparison completes, THE Pixel_Comparator SHALL return a diff image highlighting changed pixels stored to the configured storage path, a mismatch percentage rounded to two decimal places, and dimension analysis containing the width and height of each image and whether dimensions matched
4. THE Pixel_Comparator SHALL perform all comparisons deterministically without invoking any LLM
5. IF the Baseline_Image and Current_Image have different dimensions, THEN THE Pixel_Comparator SHALL include the dimension mismatch details (baseline width×height vs current width×height) in the results and proceed with comparison using the Resemble.js dimension handling configuration
6. IF the Pixel_Comparator encounters a processing error during comparison, THEN THE Pixel_Comparator SHALL return an HTTP 500 response with error envelope containing an error message indicating the comparison failure reason

### Requirement 5: Text-Extraction Diff Regression Comparison

**User Story:** As a QA engineer, I want to compare text content between a baseline and current screenshot, so that I can detect text changes, typos, or missing copy.

#### Acceptance Criteria

1. WHEN "Text-Extraction Diff" mode is selected, THE Text_Extractor SHALL send both Baseline_Image and Current_Image to the Jina vision model for text extraction, awaiting each response within the timeout configured via `VISION_TIMEOUT_MS` in `.env` (default: 30000 milliseconds)
2. WHEN text is extracted from both images, THE Diff_Engine SHALL perform a deterministic text diff algorithm to identify additions, removals, and modifications
3. WHEN diff completes, THE VQA_System SHALL return structured results including: extracted text from each image, line-by-line diff output, and a summary of changes containing counts of total lines added, removed, and modified
4. THE Diff_Engine SHALL perform all diff operations deterministically without invoking any LLM
5. IF the Vision_Service fails to extract text from either image, THEN THE Text_Extractor SHALL return an HTTP 502 response with error details indicating which image failed
6. IF the Vision_Service extracts empty text from both images, THEN THE VQA_System SHALL return a response indicating no text content was detected in either image and SHALL skip the diff operation

### Requirement 6: Hybrid Regression Comparison

**User Story:** As a QA engineer, I want to run both pixel-level and text-extraction comparisons simultaneously, so that I can get a comprehensive view of visual and content changes.

#### Acceptance Criteria

1. WHEN "Hybrid" mode is selected with valid Baseline_Image and Current_Image, THE VQA_System SHALL execute Pixel_Comparator and Text_Extractor analyses concurrently on the same image pair, with a per-analysis timeout configured via `HYBRID_ANALYSIS_TIMEOUT_MS` in `.env` (default: 30000 ms)
2. WHEN both analyses complete successfully, THE VQA_System SHALL merge results into a unified response containing a `pixelDiff` section (diff image, mismatch percentage, dimension analysis) and a `textDiff` section (extracted text, line-by-line diff, change summary)
3. IF one analysis completes but the other fails or times out, THEN THE VQA_System SHALL return an HTTP 200 response with partial results containing the successful analysis output and an error indicator specifying the failed analysis type, failure reason, and a flag marking the response as partial
4. IF both analyses fail or time out, THEN THE VQA_System SHALL return an HTTP 502 response with error envelope containing failure reasons for each analysis
5. THE VQA_System SHALL include in the hybrid response a `executionTimeMs` field reporting wall-clock elapsed time in milliseconds from request receipt to final response assembly

### Requirement 7: Severity Scoring via Reporting Model

**User Story:** As a QA engineer, I want each finding to receive a numeric severity score, so that I can prioritize issues for remediation.

#### Acceptance Criteria

1. WHEN analysis findings are produced (from any mode), THE Report_Service SHALL send the findings to the Groq reporting model configured via `REPORT_MODEL_NAME` and `REPORT_API_KEY` in `.env`, awaiting a response within the timeout configured via `REPORT_TIMEOUT_MS` in `.env` (default: 30000 milliseconds)
2. THE Report_Service SHALL use a DIFFERENT model instance from the Vision_Service, served via the Groq API endpoint configured via `REPORT_API_URL` in `.env`
3. THE Report_Service SHALL assign each finding a Severity_Score on the 1–5 scale (1=Info, 2=Low, 3=Medium, 4=High, 5=Critical), and IF the model returns a score outside the 1–5 range, THEN THE Report_Service SHALL clamp the score to the nearest valid bound
4. THE Report_Service SHALL return scored findings with justification text for each severity assignment, and SHALL score every finding in the input (no findings may be dropped or omitted)
5. IF the Groq reporting API returns an error, THEN THE Report_Service SHALL return an HTTP 502 response with error envelope containing upstream error details
6. IF the Groq reporting API does not respond within the configured `REPORT_TIMEOUT_MS` duration, THEN THE Report_Service SHALL abort the request and return an HTTP 504 response with error envelope `{ success: false, error: { code: "REPORT_API_TIMEOUT", message, details } }`

### Requirement 8: HTML Report Generation

**User Story:** As a QA engineer, I want to download a comprehensive HTML report of my analysis, so that I can share findings with stakeholders.

#### Acceptance Criteria

1. WHEN scored findings are available, THE Report_Generator SHALL produce a self-contained downloadable HTML file with all CSS, JavaScript, and images embedded inline (no external resource references)
2. THE Report_Generator SHALL include a summary header section with timestamp in ISO 8601 format, analysis mode used (Current Sprint, Pixel-by-Pixel, Text-Extraction Diff, or Hybrid), and the configuration thresholds applied during analysis (pixel diff threshold, severity scale)
3. THE Report_Generator SHALL include a findings table with columns: issue description, category, severity score, location/element
4. THE Report_Generator SHALL include a pie chart showing severity distribution using inline Chart.js
5. IF the analysis mode is Regression, THEN THE Report_Generator SHALL include side-by-side image comparison with the diff overlay image produced by the Pixel_Comparator, with all images base64-encoded inline
6. THE Report_Generator SHALL include AI-generated recommendations and fix suggestions from the Report_Service
7. THE Report_Generator SHALL produce reports for both "Current Sprint" and "Regression" analysis modes
8. THE Report_Generator SHALL use server-side HTML templating (Handlebars) to produce the report
9. WHEN the report is generated, THE VQA_System SHALL return the report as a downloadable file with `Content-Disposition: attachment` header, `Content-Type: text/html` header, and a filename following the pattern `vqa-report-{mode}-{timestamp}.html`
10. IF report generation fails due to a template rendering error or missing data, THEN THE Report_Generator SHALL return an HTTP 500 response with error envelope `{ success: false, error: { code: "REPORT_GENERATION_FAILED", message, details } }`
11. IF the analysis produced zero findings, THEN THE Report_Generator SHALL produce a report containing the summary header and a message indicating no issues were detected, with an empty findings table

### Requirement 9: Environment Configuration

**User Story:** As a developer, I want all model choices, thresholds, feature toggles, and settings managed via a single `.env` file, so that nothing is hardcoded and the system is easily configurable.

#### Acceptance Criteria

1. WHEN the VQA_System starts, THE VQA_System SHALL load all configuration from a single `.env` file at the project root using the dotenv library, and SHALL not reload configuration after startup
2. THE VQA_System SHALL support the following prefixed configuration groups: `VISION_` (Jina model settings), `REPORT_` (Groq model settings), `PIXEL_` (comparison thresholds), `UPLOAD_` (file constraints), `MENU_` (feature toggles), `MODE_` (sub-mode toggles), `APP_` (server settings), `HISTORY_` (persistence settings)
3. THE VQA_System SHALL treat the following variables as required (no defaults): `VISION_MODEL_NAME`, `VISION_API_KEY`, `VISION_API_URL`, `REPORT_MODEL_NAME`, `REPORT_API_KEY`, `REPORT_API_URL`; and SHALL treat the following variables as optional with defaults: `PIXEL_DIFF_THRESHOLD` (default: 5, valid range: 0–100, representing percentage), `UPLOAD_MAX_SIZE_MB` (default: 5, valid range: 1–50), `UPLOAD_ACCEPTED_FORMATS` (default: "png,jpg,jpeg,webp"), `UPLOAD_STORAGE_PATH` (default: "./uploads"), `MENU_CURRENT_SPRINT_ENABLED` (default: "true"), `MENU_REGRESSION_ENABLED` (default: "true"), `MODE_PIXEL_ENABLED` (default: "true"), `MODE_TEXT_ENABLED` (default: "true"), `MODE_HYBRID_ENABLED` (default: "true"), `APP_PORT` (default: 3000, valid range: 1024–65535), `HISTORY_RETENTION_DAYS` (default: 30, valid range: 1–365), `HISTORY_STORAGE_PATH` (default: "./history")
4. IF a required `.env` variable is missing at startup, THEN THE VQA_System SHALL log an error message containing the missing variable name and a description of its expected purpose, and SHALL exit with a non-zero exit code without throwing an unhandled exception
5. IF an `.env` variable contains a value that does not match its expected type or is outside its valid range (e.g., non-numeric port, threshold above 100, or non-boolean toggle value), THEN THE VQA_System SHALL log an error message identifying the variable name, the invalid value provided, and the expected format, and SHALL exit with a non-zero exit code
6. THE VQA_System SHALL not hardcode any model name, API key, threshold, file path, or feature toggle; all such values SHALL be sourced exclusively from the loaded `.env` configuration

### Requirement 10: API Design and Versioning

**User Story:** As a developer, I want a well-structured RESTful API with URL path versioning, so that the system can evolve without breaking existing integrations.

#### Acceptance Criteria

1. THE VQA_System SHALL expose all endpoints under the `/api/v1/` URL path prefix
2. THE VQA_System SHALL provide the following endpoints: `POST /api/v1/upload` (image upload, Content-Type: multipart/form-data), `POST /api/v1/analyze/new-feature` (Current Sprint analysis, Content-Type: application/json), `POST /api/v1/analyze/regression` (Regression analysis, Content-Type: application/json), `GET /api/v1/reports/:id` (retrieve report metadata), `GET /api/v1/reports/:id/download` (download HTML report), `GET /api/v1/history` (list comparison history with pagination)
3. WHEN an API error occurs, THE VQA_System SHALL return a JSON error envelope: `{ success: false, error: { code: string, message: string, details: object } }` with an appropriate HTTP status code (400 for validation errors, 404 for not found, 413/415 for upload errors, 500 for internal errors, 502/504 for upstream failures)
4. WHEN an API request succeeds, THE VQA_System SHALL return a JSON response: `{ success: true, data: object }`
5. WHEN a request body is missing required fields, contains invalid field types, or has an unsupported Content-Type header, THE VQA_System SHALL return an HTTP 400 response with the error envelope identifying the specific validation failure
6. IF a request references a resource that does not exist (e.g., non-existent report ID), THEN THE VQA_System SHALL return an HTTP 404 response with error envelope `{ success: false, error: { code: "NOT_FOUND", message, details } }`

### Requirement 11: Frontend User Interface

**User Story:** As a QA engineer, I want an intuitive React-based interface for uploading images and viewing results, so that I can perform visual QA without command-line interaction.

#### Acceptance Criteria

1. THE VQA_System SHALL provide a React + TypeScript single-page application as the frontend
2. THE VQA_System SHALL use React Context with useReducer for global state management
3. THE VQA_System SHALL render the two top-level menu options ("Current Sprint" and "Regression") as the primary navigation, and SHALL visually disable any workflow whose corresponding `.env` toggle is set to disabled
4. WHEN the user selects a workflow, THE VQA_System SHALL render the appropriate upload form: a single image file input for "Current Sprint", or dual image file inputs (Baseline and Current) with a sub-mode selector ("Pixel-by-Pixel", "Text-Extraction Diff", "Hybrid") for "Regression"
5. WHEN analysis is complete, THE VQA_System SHALL display results inline showing: a summary of total findings count grouped by severity (1–5), a list of individual findings with category, description, severity score, and location, and a download button that retrieves the HTML report file
6. WHILE an analysis is in progress, THE VQA_System SHALL display a loading indicator that communicates the current processing phase (uploading, analyzing, generating report)
7. IF the upload or analysis API returns an error response, THEN THE VQA_System SHALL display an error message indicating the failure reason and SHALL allow the user to retry the operation without losing previously entered form data
8. WHEN the user selects a file for upload, THE VQA_System SHALL validate that the file size does not exceed 5 MB and the format is one of PNG, JPG, JPEG, or WebP before submitting, and SHALL display a validation message identifying the constraint violation if validation fails

### Requirement 12: LLM Provider Integration Architecture

**User Story:** As a developer, I want an abstracted LLM integration layer with separate adapters for Jina and Groq, so that I can swap providers without changing business logic.

#### Acceptance Criteria

1. THE VQA_System SHALL implement an abstract LLM interface defining at minimum two method contracts: one for vision analysis (accepts image input, returns structured findings) and one for text generation (accepts analysis findings, returns scored results with recommendations)
2. THE VQA_System SHALL implement a Jina adapter that fulfills the vision analysis interface contract for image evaluation and text extraction operations
3. THE VQA_System SHALL implement a Groq adapter that fulfills the text generation interface contract for severity scoring and recommendation generation operations
4. THE VQA_System SHALL configure each adapter independently via `.env` variables using the `VISION_` prefix for the vision adapter and the `REPORT_` prefix for the reporting adapter, including at minimum: API URL, API key, and model name per adapter
5. THE VQA_System SHALL allow swapping either provider by changing only `.env` configuration and providing a new adapter implementation, without modifying the analysis workflow or report orchestration code
6. IF an adapter receives an error response from its upstream LLM provider, THEN THE VQA_System SHALL translate the provider-specific error into a common error format containing an error code, a message indicating the failure reason, and the originating provider name
7. THE VQA_System SHALL configure a per-adapter request timeout via `.env` variables (`VISION_TIMEOUT_MS` for the vision adapter, `REPORT_TIMEOUT_MS` for the reporting adapter, default: 30000 milliseconds each), and IF a request exceeds the configured timeout, THEN THE VQA_System SHALL abort the request and return a timeout error in the common error format

### Requirement 13: Comparison History and Persistence

**User Story:** As a QA engineer, I want comparison history stored locally, so that I can track regression trends over time.

#### Acceptance Criteria

1. WHEN a comparison completes, THE History_Store SHALL persist comparison metadata (timestamp, mode, file references, summary scores) to a local JSON file, appending the new record to the existing history array
2. THE History_Store SHALL store data at the path configured via `HISTORY_STORAGE_PATH` in `.env`
3. THE History_Store SHALL retain records for the duration configured via `HISTORY_RETENTION_DAYS` in `.env` (default: 30 days, minimum: 1 day, maximum: 365 days)
4. WHEN a retention period expires, THE History_Store SHALL remove expired records during the next write operation
5. THE VQA_System SHALL expose a `GET /api/v1/history` endpoint that accepts `page` (default: 1) and `pageSize` (default: 20, maximum: 100) query parameters and returns comparison history sorted by timestamp descending, including pagination metadata (totalRecords, totalPages, currentPage, pageSize) in the response
6. IF the configured `HISTORY_STORAGE_PATH` does not exist or is not writable, THEN THE History_Store SHALL return an error response indicating the storage path is unavailable and SHALL NOT discard the comparison results from the current request
7. IF the history JSON file contains malformed data, THEN THE History_Store SHALL rename the corrupted file with a `.corrupted` suffix, create a new empty history file, and log an error message indicating the corruption

### Requirement 14: Tool-Agnostic Execution

**User Story:** As a developer, I want the system to run in any IDE-based coding agent (Claude, GitHub Copilot, or others), so that the team is not locked into a specific development tool.

#### Acceptance Criteria

1. THE VQA_System SHALL have no runtime or install-time dependencies on IDE extensions, IDE-specific task runners, or proprietary agent APIs, verifiable by successful installation and execution using only the `npm` CLI in a plain terminal session outside any IDE
2. THE VQA_System SHALL declare a minimum supported Node.js version (>=18.0.0) and npm version (>=9.0.0) in the `engines` field of `package.json`, and SHALL use only standard Node.js/npm tooling for installation and execution
3. THE VQA_System SHALL provide a `package.json` with at minimum the following named scripts for both frontend and backend: `build`, `start`, `test`, and `dev`
4. THE VQA_System SHALL include a README with setup instructions covering macOS, Windows, and Linux environments, requiring only Node.js, npm, and a terminal to complete setup
5. THE VQA_System SHALL store all secrets and configuration in `.env` rather than IDE-specific settings files (such as `.vscode/settings.json`, `.idea/`, or `.cursor/`)
6. THE VQA_System SHALL include a `.env.example` file at the project root listing all required environment variable keys with placeholder values and comments describing each variable's purpose
