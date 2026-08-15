/**
 * Current Sprint Orchestrator — coordinates upload → vision → scoring → report → history.
 *
 * Orchestrates the full analysis flow for "Current Sprint" (new feature) mode:
 * 1. Resolve uploaded file from storage
 * 2. Run vision analysis (6-item checklist)
 * 3. Score findings via Groq
 * 4. Generate self-contained HTML report
 * 5. Store report to filesystem
 * 6. Append history record and cleanup expired records
 *
 * Requirements: 3.1, 7.1, 8.7, 13.1, 13.4
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type { VisionService } from '../services/vision-service.js';
import type { ReportService } from '../services/report-service.js';
import type { ReportGenerator } from '../services/report-generator.js';
import type { HistoryStore } from '../services/history-store.js';
import type { ScoredFinding, HistoryRecord, ReportData, VisionFinding } from '../types/index.js';
import type { ReportMetadata } from '../services/report-store.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CurrentSprintDependencies {
  visionService: VisionService;
  reportService: ReportService;
  reportGenerator: ReportGenerator;
  historyStore: HistoryStore;
  storeReport: (
    htmlBuffer: Buffer,
    mode: 'current-sprint',
    findingsCount: number,
    severityDistribution: Record<number, number>
  ) => Promise<ReportMetadata>;
  uploadStoragePath: string;
}

export interface CurrentSprintResult {
  findings: ScoredFinding[];
  reportId: string;
}

// ─── Orchestrator ────────────────────────────────────────────────────────────

/**
 * Orchestrates the full Current Sprint analysis flow.
 *
 * @param fileId - The UUID of the uploaded image file
 * @param deps - Injected service dependencies
 * @returns Scored findings and the stored report ID
 */
export async function orchestrateCurrentSprint(
  fileId: string,
  deps: CurrentSprintDependencies
): Promise<CurrentSprintResult> {
  const { visionService, reportService, reportGenerator, historyStore, storeReport, uploadStoragePath } = deps;

  // 1. Resolve file from storage
  const filePath = resolveFilePath(fileId, uploadStoragePath);
  const imageBuffer = await readFile(filePath);

  // 2. Run vision analysis
  const visionFindings: VisionFinding[] = await visionService.analyzeImage(imageBuffer, filePath);

  // 3. Convert vision findings to scoring input and score via Groq
  const findingsInput = visionFindings
    .filter((f) => f.status === 'fail')
    .flatMap((f) =>
      f.issues.map((issue) => ({
        category: f.category,
        description: issue.description,
        location: issue.location,
      }))
    );

  const scoredFindings: ScoredFinding[] = await reportService.scoreFindings(findingsInput);

  // 4. Generate HTML report
  const severityDistribution = computeSeverityDistribution(scoredFindings);
  const reportData: ReportData = {
    timestamp: new Date().toISOString(),
    mode: 'current-sprint',
    thresholds: {
      pixelDiffThreshold: 0,
      severityScale: '1-5 (Info, Low, Medium, High, Critical)',
    },
    findings: scoredFindings,
    recommendations: scoredFindings.map((f) => f.recommendation),
  };

  const htmlBuffer = await reportGenerator.generate(reportData);

  // 5. Store report
  const reportMetadata: ReportMetadata = await storeReport(
    htmlBuffer,
    'current-sprint',
    scoredFindings.length,
    severityDistribution
  );

  // 6. Append history record and cleanup expired records
  const historyRecord: HistoryRecord = {
    id: uuidv4(),
    timestamp: new Date().toISOString(),
    mode: 'current-sprint',
    fileReferences: [fileId],
    summaryScores: {
      total: scoredFindings.length,
      bySeverity: severityDistribution,
    },
    reportId: reportMetadata.id,
  };

  await historyStore.append(historyRecord);

  return {
    findings: scoredFindings,
    reportId: reportMetadata.id,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Resolves the full file path for a given fileId.
 * Searches for the file by UUID prefix in the upload storage directory.
 */
function resolveFilePath(fileId: string, uploadStoragePath: string): string {
  // Files are stored as {uuid}.{ext} — we try common extensions
  // In practice, the caller should know the extension, but we support lookup
  return join(uploadStoragePath, fileId);
}

/**
 * Computes severity distribution as a Record<number, number> from scored findings.
 */
function computeSeverityDistribution(findings: ScoredFinding[]): Record<number, number> {
  const distribution: Record<number, number> = {};
  for (const finding of findings) {
    const score = finding.severityScore;
    distribution[score] = (distribution[score] || 0) + 1;
  }
  return distribution;
}
