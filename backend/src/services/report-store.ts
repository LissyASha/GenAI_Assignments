/**
 * Report Store — Persists generated HTML reports and their metadata to the filesystem.
 *
 * Reports are stored under {config.history.storagePath}/reports/ with:
 * - {id}.meta.json — metadata JSON
 * - vqa-report-{mode}-{timestamp}.html — the actual HTML report
 *
 * Requirements: 8.9, 8.10, 10.2
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import type { AnalysisMode } from '../types/index.js';

/** Report metadata stored as JSON alongside the HTML file. */
export interface ReportMetadata {
  id: string;
  createdAt: string;
  mode: string;
  filename: string;
  storedPath: string;
  findingsCount: number;
  severityDistribution: Record<number, number>;
}

/**
 * Generates a compact ISO 8601 timestamp string for filenames.
 * Format: YYYYMMDDTHHmmss (no separators except the T)
 */
function compactTimestamp(date: Date): string {
  return date.toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, '');
}

/**
 * Stores a generated HTML report to the filesystem and writes its metadata.
 *
 * @param htmlBuffer - The rendered HTML report content
 * @param mode - The analysis mode used (current-sprint, pixel, text-diff, hybrid)
 * @param findingsCount - Number of findings in the report
 * @param severityDistribution - Distribution of findings by severity score
 * @returns The stored report metadata including the generated ID
 */
export async function storeReport(
  htmlBuffer: Buffer,
  mode: AnalysisMode,
  findingsCount: number,
  severityDistribution: Record<number, number>
): Promise<ReportMetadata> {
  const reportsDir = join(config.history.storagePath, 'reports');

  // Ensure the reports directory exists
  await mkdir(reportsDir, { recursive: true });

  const id = uuidv4();
  const now = new Date();
  const timestamp = compactTimestamp(now);
  const filename = `vqa-report-${mode}-${timestamp}.html`;
  const storedPath = join(reportsDir, filename);

  const metadata: ReportMetadata = {
    id,
    createdAt: now.toISOString(),
    mode,
    filename,
    storedPath,
    findingsCount,
    severityDistribution,
  };

  // Write the HTML report file
  await writeFile(storedPath, htmlBuffer);

  // Write the metadata JSON file
  const metadataPath = join(reportsDir, `${id}.meta.json`);
  await writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');

  return metadata;
}
