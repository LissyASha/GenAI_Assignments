# Visual QA Automation

A tool-agnostic visual comparison and reporting platform for QA teams. Upload screenshots, run visual quality checks, perform regression comparisons, and generate severity-scored HTML reports — all from any terminal.

## What It Does

- **Current Sprint**: Evaluate a single screenshot against a 6-item visual checklist (layout, alignment, text readability, spacing, colour contrast, missing/extra elements) using Jina's vision model.
- **Regression**: Compare baseline and current screenshots using pixel-level diff (Resemble.js), text-extraction diff, or both (hybrid mode).
- **Severity Scoring**: All findings are scored 1–5 via the Groq API with justifications and recommendations.
- **HTML Reports**: Download self-contained HTML reports with findings tables, pie charts, image comparisons, and AI-generated recommendations.

## Prerequisites

| Requirement | Version |
|-------------|---------|
| Node.js     | >= 18.0.0 |
| npm         | >= 9.0.0 |
| Terminal    | Any (bash, zsh, PowerShell, cmd) |

No IDE extensions, browser automation tools, or databases are required. The system runs entirely with Node.js, npm, and a terminal.

## Setup

### 1. Clone the repository

```bash
git clone <repository-url>
cd Visual_Regression_WithNew_Mdfile
```

### 2. Install dependencies

```bash
npm install
```

This installs dependencies for both the backend and frontend workspaces.

### 3. Configure environment variables

```bash
cp .env.example .env
```

Open `.env` and fill in the required values:

| Variable | Required | Description |
|----------|----------|-------------|
| `VISION_MODEL_NAME` | Yes | Jina vision model identifier |
| `VISION_API_KEY` | Yes | Jina API key |
| `VISION_API_URL` | Yes | Jina API endpoint URL |
| `REPORT_MODEL_NAME` | Yes | Groq model identifier |
| `REPORT_API_KEY` | Yes | Groq API key |
| `REPORT_API_URL` | Yes | Groq API endpoint URL |

All other variables are optional with sensible defaults. See `.env.example` for the full list with descriptions.

## Running the Application

### Development Mode

Start both backend and frontend in watch mode:

```bash
npm run dev
```

Or start them individually:

```bash
# Backend only (with hot reload)
npm run dev --workspace=backend

# Frontend only (Vite dev server)
npm run dev --workspace=frontend
```

### Production Build

Build both packages:

```bash
npm run build
```

Start the backend server (serves the API):

```bash
npm start
```

## Running Tests

Run all tests across both packages:

```bash
npm test
```

Run tests for a specific workspace:

```bash
# Backend tests
npm test --workspace=backend

# Frontend tests
npm test --workspace=frontend
```

## API Endpoints

All endpoints are served under `/api/v1/`:

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/upload` | Upload an image (multipart/form-data) |
| POST | `/api/v1/analyze/new-feature` | Run Current Sprint analysis |
| POST | `/api/v1/analyze/regression` | Run Regression analysis |
| GET | `/api/v1/reports/:id` | Get report metadata |
| GET | `/api/v1/reports/:id/download` | Download HTML report |
| GET | `/api/v1/history` | List comparison history (paginated) |
| GET | `/api/v1/config/menu` | Get menu/mode toggle configuration |

## Project Structure

```
├── backend/          # Node.js + Express API
│   ├── src/
│   │   ├── adapters/    # LLM provider adapters (Jina, Groq)
│   │   ├── config/      # Environment configuration
│   │   ├── types/       # TypeScript type definitions
│   │   └── server.ts    # Express app entry point
│   └── tests/
├── frontend/         # React + TypeScript SPA
│   ├── src/
│   └── index.html
├── .env.example      # Environment variable template
├── .env              # Your local configuration (git-ignored)
└── package.json      # Root workspace configuration
```

## Platform Notes

This project uses standard Node.js tooling and runs identically on macOS, Windows, and Linux. The same commands work across all platforms:

### macOS

```bash
# Ensure Node.js >= 18 is installed (via Homebrew, nvm, or nodejs.org)
node --version
npm --version

npm install
cp .env.example .env
npm run dev
```

### Windows

```powershell
# Ensure Node.js >= 18 is installed (via nodejs.org installer, nvm-windows, or winget)
node --version
npm --version

npm install
copy .env.example .env
npm run dev
```

### Linux

```bash
# Ensure Node.js >= 18 is installed (via nvm, NodeSource, or package manager)
node --version
npm --version

npm install
cp .env.example .env
npm run dev
```

## Configuration

All configuration is managed through the `.env` file. No IDE-specific settings are required. See `.env.example` for the complete list of configurable options including:

- Vision and Report model settings (API keys, URLs, timeouts)
- Pixel comparison thresholds
- Upload constraints (max size, accepted formats, storage path)
- Menu and workflow toggles
- History retention settings
- Application port

## License

Private — not for distribution.
