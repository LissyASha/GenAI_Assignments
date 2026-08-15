/**
 * Regression Orchestrator — coordinates upload → analysis (pixel/text/hybrid) → scoring → report → history.
 *
 * Orchestrates the full analysis flow for "Regression" mode:
 * 1. Resolve both baseline and current files from storage
 * 2. Based on mode, run the appropriate analysis (pixel, text-diff, or hybrid)
 * 3. Score findings via Groq
 * 4. Generate self-contained HTML report
 * 5. Store report to filesystem
 * 6. Append history record and cleanup expired records
 *
 * Requirements: 4.1, 5.1, 6.1, 7.1, 8.7, 13.1, 13.4
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type { ReportService } from '../services/report-service.js';
import type { ReportGenerator } from '../services/report-generator.js';
import type { HistoryStore } from '../services/history-store.js';
import type { HybridAnalyzer, HybridAnalysisResult } from '../services/hybrid-analyzer.js';
import type { TextExtractor, TextExtractionResult } from '../services/text-extractor.js';
import type {
  ScoredFinding,
  HistoryRecord,
  ReportData,
  AnalysisMode,
  PixelComparisonResult,
  DiffResult,
} from '../types/index.js';
import type { ReportMetadata } from '../services/report-store.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export type RegressionMode = 'pixel' | 'text-diff' | 'hybrid';

export interface RegressionDependencies {
  reportService: ReportService;
  reportGenerator: ReportGenerator;
  historyStore: HistoryStore;
  storeReport: (
    htmlBuffer: Buffer,
    mode: AnalysisMode,
    findingsCount: number,
    severityDistribution: Record<number, number>
  ) => Promise<ReportMetadata>;
  pixelCompare: (baselinePath: string, currentPath: string) => Promise<PixelComparisonResult>;
  textExtractor: TextExtractor;
  hybridAnalyzer: HybridAnalyzer;
  uploadStoragePath: string;
  pixelDiffThreshold: number;
}

export interface RegressionResult {
  results: {
    pixelDiff?: PixelComparisonResult;
    textDiff?: DiffResult | null;
    textExtraction?: TextExtractionResult;
    hybridResult?: HybridAnalysisResult;
    scoredFindings: ScoredFinding[];
  };
  reportId: string;
}

// ─── Orchestrator ────────────────────────────────────────────────────────────

/**
 * Orchestrates the full Regression analysis flow.
 *
 * @param baselineFileId - UUID of the uploaded baseline image
 * @param currentFileId - UUID of the uploaded current image
 * @param mode - The regression comparison mode (pixel, text-diff, or hybrid)
 * @param deps - Injected service dependencies
 * @returns Analysis results and the stored report ID
 */
export async function orchestrateRegression(
  baselineFileId: string,
  currentFileId: string,
  mode: RegressionMode,
  deps: RegressionDependencies
): Promise<RegressionResult> {
  const {
    reportService,
    reportGenerator,
    historyStore,
    storeReport,
    pixelCompare,
    textExtractor,
    hybridAnalyzer,
    uploadStoragePath,
    pixelDiffThreshold,
  } = deps;

  // 1. Resolve both files from storage
  const baselinePath = resolveFilePath(baselineFileId, uploadStoragePath);
  const currentPath = resolveFilePath(currentFileId, uploadStoragePath);

  // 2. Run analysis based on mode
  let pixelDiff: PixelComparisonResult | undefined;
  let textExtractionResult: TextExtractionResult | undefined;
  let hybridResult: HybridAnalysisResult | undefined;
  let findingsInput: Array<{ category: string; description: string; location: string }> = [];

  switch (mode) {
    case 'pixel': {
      pixelDiff = await pixelCompare(baselinePath, currentPath);
      findingsInput = buildPixelFindings(pixelDiff, pixelDiffThreshold);
      break;
    }
    case 'text-diff': {
      textExtractionResult = await textExtractor.extractFromPair(baselinePath, currentPath);
      findingsInput = buildTextDiffFindings(textExtractionResult);
      break;
    }
    case 'hybrid': {
      hybridResult = await hybridAnalyzer.analyze(baselinePath, currentPath);
      findingsInput = buildHybridFindings(hybridResult, pixelDiffThreshold);
      break;
    }
  }

  // 3. Score findings via Groq
  const scoredFindings: ScoredFinding[] = await reportService.scoreFindings(findingsInput);

  // 4. Generate HTML report
  const severityDistribution = computeSeverityDistribution(scoredFindings);
  const analysisMode: AnalysisMode = mode === 'text-diff' ? 'text-diff' : mode;

  const reportData: ReportData = {
    timestamp: new Date().toISOString(),
    mode: analysisMode,
    thresholds: {
      pixelDiffThreshold,
      severityScale: '1-5 (Info, Low, Medium, High, Critical)',
    },
    findings: scoredFindings,
    pixelDiff: pixelDiff ?? hybridResult?.pixelDiff ?? undefined,
    textDiff: textExtractionResult?.diff ?? hybridResult?.textDiff?.diff ?? undefined,
    recommendations: scoredFindings.map((f) => f.recommendation),
  };

  // Include base64 images for regression reports if pixel diff is available
  if (pixelDiff || hybridResult?.pixelDiff) {
    const [baselineBuffer, currentBuffer] = await Promise.all([
      readFile(baselinePath),
      readFile(currentPath),
    ]);
    const diffPath = pixelDiff?.diffImagePath ?? hybridResult?.pixelDiff?.diffImagePath;
    let diffBuffer: Buffer | undefined;
    if (diffPath) {
      diffBuffer = await readFile(diffPath);
    }
    reportData.images = {
      baseline: baselineBuffer.toString('base64'),
      current: currentBuffer.toString('base64'),
      diff: diffBuffer?.toString('base64') ?? '',
    };
  }

  const htmlBuffer = await reportGenerator.generate(reportData);

  // 5. Store report
  const reportMetadata: ReportMetadata = await storeReport(
    htmlBuffer,
    analysisMode,
    scoredFindings.length,
    severityDistribution
  );

  // 6. Append history record and cleanup expired records
  const historyRecord: HistoryRecord = {
    id: uuidv4(),
    timestamp: new Date().toISOString(),
    mode: analysisMode,
    fileReferences: [baselineFileId, currentFileId],
    summaryScores: {
      total: scoredFindings.length,
      bySeverity: severityDistribution,
    },
    reportId: reportMetadata.id,
  };

  await historyStore.append(historyRecord);

  return {
    results: {
      pixelDiff,
      textDiff: textExtractionResult?.diff,
      textExtraction: textExtractionResult,
      hybridResult,
      scoredFindings,
    },
    reportId: reportMetadata.id,
  };
}

// ─── Finding Builders ────────────────────────────────────────────────────────

/**
 * Builds findings from pixel comparison results.
 */
function buildPixelFindings(
  pixelDiff: PixelComparisonResult,
  threshold: number
): Array<{ category: string; description: string; location: string }> {
  const findings: Array<{ category: string; description: string; location: string }> = [];

  if (!pixelDiff.withinThreshold) {
    findings.push({
      category: 'layout',
      description: `Pixel mismatch of ${pixelDiff.mismatchPercentage}% exceeds threshold of ${threshold}%`,
      location: 'Full page comparison',
    });
  }

  if (!pixelDiff.dimensionAnalysis.dimensionsMatch) {
    const { baselineWidth, baselineHeight, currentWidth, currentHeight } = pixelDiff.dimensionAnalysis;
    findings.push({
      category: 'layout',
      description: `Image dimensions differ: baseline ${baselineWidth}x${baselineHeight} vs current ${currentWidth}x${currentHeight}`,
      location: 'Image dimensions',
    });
  }

  return findings;
}

/**
 * Builds findings from text extraction diff results.
 */
function buildTextDiffFindings(
  textResult: TextExtractionResult
): Array<{ category: string; description: string; location: string }> {
  const findings: Array<{ category: string; description: string; location: string }> = [];

  if (textResult.skipped) {
    return findings;
  }

  if (textResult.diff) {
    const { summary } = textResult.diff;

    if (summary.totalAdded > 0) {
      findings.push({
        category: 'text_readability',
        description: `${summary.totalAdded} line(s) added in current screenshot`,
        location: 'Text content',
      });
    }

    if (summary.totalRemoved > 0) {
      findings.push({
        category: 'text_readability',
        description: `${summary.totalRemoved} line(s) removed from baseline`,
        location: 'Text content',
      });
    }

    if (summary.totalModified > 0) {
      findings.push({
        category: 'text_readability',
        description: `${summary.totalModified} line(s) modified between baseline and current`,
        location: 'Text content',
      });
    }
  }

  return findings;
}

/**
 * Builds findings from hybrid analysis results.
 */
function buildHybridFindings(
  hybridResult: HybridAnalysisResult,
  threshold: number
): Array<{ category: string; description: string; location: string }> {
  const findings: Array<{ category: string; description: string; location: string }> = [];

  // Pixel findings
  if (hybridResult.pixelDiff) {
    findings.push(...buildPixelFindings(hybridResult.pixelDiff, threshold));
  }

  // Text findings
  if (hybridResult.textDiff && !hybridResult.textDiff.skipped && hybridResult.textDiff.diff) {
    const textFindings = buildTextDiffFindings(hybridResult.textDiff);
    findings.push(...textFindings);
  }

  return findings;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Resolves the full file path for a given fileId.
 */
function resolveFilePath(fileId: string, uploadStoragePath: string): string {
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
