import type { UploadResult, ScoredFinding, ApiResponse, AnalysisMode } from '../types';

/**
 * API client for communicating with the Visual QA backend.
 *
 * Requirements: 11.5, 11.6, 11.7
 */

const API_BASE = '/api/v1';

/**
 * Checks the API response envelope and throws on error.
 */
async function handleResponse<T>(response: Response): Promise<T> {
  let json: ApiResponse<T>;
  try {
    json = await response.json() as ApiResponse<T>;
  } catch {
    throw new Error(`Server returned ${response.status}: ${response.statusText || 'Unable to parse response'}`);
  }

  if (!json.success) {
    const errorMessage = json.error?.message ?? `Request failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return json.data;
}

/**
 * Upload an image file to the backend.
 * POST /api/v1/upload (multipart/form-data)
 */
export async function uploadFile(file: File): Promise<UploadResult> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    body: formData,
  });

  return handleResponse<UploadResult>(response);
}

/**
 * Trigger a new-feature (Current Sprint) analysis.
 * POST /api/v1/analyze/new-feature
 */
export async function analyzeNewFeature(fileId: string): Promise<{ findings: ScoredFinding[]; reportId: string }> {
  const response = await fetch(`${API_BASE}/analyze/new-feature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId }),
  });

  return handleResponse<{ findings: ScoredFinding[]; reportId: string }>(response);
}

/**
 * Trigger a regression analysis.
 * POST /api/v1/analyze/regression
 * 
 * The response format depends on the mode:
 * - pixel: { diffImagePath, mismatchPercentage, withinThreshold, dimensionAnalysis }
 * - text-diff: { baselineText, currentText, diff, skipped }
 * - hybrid: { pixelDiff, textDiff, executionTimeMs, partial }
 */
export async function analyzeRegression(
  baselineFileId: string,
  currentFileId: string,
  mode: AnalysisMode
): Promise<{ findings: ScoredFinding[]; reportId: string; images?: { baseline: string; current: string; diff: string } }> {
  const response = await fetch(`${API_BASE}/analyze/regression`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baselineFileId, currentFileId, mode }),
  });

  const data = await handleResponse<any>(response);

  // Transform raw result into findings format for the UI
  const findings: ScoredFinding[] = [];

  if (mode === 'pixel' || (mode === 'hybrid' && data.pixelDiff)) {
    const pixelData = mode === 'pixel' ? data : data.pixelDiff;
    if (pixelData && !pixelData.withinThreshold) {
      findings.push({
        category: 'layout',
        description: `Pixel mismatch of ${pixelData.mismatchPercentage}% detected (threshold exceeded)`,
        location: 'Full page comparison',
        severityScore: pixelData.mismatchPercentage > 20 ? 5 : pixelData.mismatchPercentage > 10 ? 4 : 3,
        severityLabel: pixelData.mismatchPercentage > 20 ? 'Critical' : pixelData.mismatchPercentage > 10 ? 'High' : 'Medium',
        justification: `The pixel difference of ${pixelData.mismatchPercentage}% exceeds the configured threshold`,
        recommendation: 'Review the visual changes between baseline and current screenshots',
      });
    }
    if (pixelData && !pixelData.dimensionAnalysis?.dimensionsMatch) {
      const da = pixelData.dimensionAnalysis;
      findings.push({
        category: 'layout',
        description: `Image dimensions differ: baseline ${da.baselineWidth}×${da.baselineHeight} vs current ${da.currentWidth}×${da.currentHeight}`,
        location: 'Image dimensions',
        severityScore: 4,
        severityLabel: 'High',
        justification: 'Different image dimensions indicate a layout change',
        recommendation: 'Ensure screenshots are captured at the same viewport size',
      });
    }
    if (pixelData && pixelData.withinThreshold) {
      findings.push({
        category: 'layout',
        description: `Pixel comparison passed — ${pixelData.mismatchPercentage}% mismatch is within threshold`,
        location: 'Full page comparison',
        severityScore: 1,
        severityLabel: 'Info',
        justification: 'The visual difference is within acceptable tolerance',
        recommendation: 'No action needed',
      });
    }
  }

  if (mode === 'text-diff' || (mode === 'hybrid' && data.textDiff)) {
    const textData = mode === 'text-diff' ? data : data.textDiff;
    if (textData && textData.diff && !textData.skipped) {
      const { summary } = textData.diff;
      if (summary.totalAdded > 0) {
        findings.push({
          category: 'text_readability',
          description: `${summary.totalAdded} line(s) added in current screenshot`,
          location: 'Text content',
          severityScore: 2,
          severityLabel: 'Low',
          justification: 'New text content detected',
          recommendation: 'Verify the added text is intentional',
        });
      }
      if (summary.totalRemoved > 0) {
        findings.push({
          category: 'text_readability',
          description: `${summary.totalRemoved} line(s) removed from baseline`,
          location: 'Text content',
          severityScore: 3,
          severityLabel: 'Medium',
          justification: 'Text content was removed',
          recommendation: 'Verify the removed text was intentionally deleted',
        });
      }
      if (summary.totalModified > 0) {
        findings.push({
          category: 'text_readability',
          description: `${summary.totalModified} line(s) modified between versions`,
          location: 'Text content',
          severityScore: 2,
          severityLabel: 'Low',
          justification: 'Text content was changed',
          recommendation: 'Review modified text for correctness',
        });
      }
      if (summary.totalAdded === 0 && summary.totalRemoved === 0 && summary.totalModified === 0) {
        findings.push({
          category: 'text_readability',
          description: 'No text differences detected between baseline and current',
          location: 'Text content',
          severityScore: 1,
          severityLabel: 'Info',
          justification: 'Text content is identical',
          recommendation: 'No action needed',
        });
      }
    } else if (textData && textData.skipped) {
      findings.push({
        category: 'text_readability',
        description: 'No text content detected in either image',
        location: 'Text content',
        severityScore: 1,
        severityLabel: 'Info',
        justification: 'Both images appear to have no readable text',
        recommendation: 'This is expected for purely graphical content',
      });
    }
  }

  if (findings.length === 0) {
    findings.push({
      category: 'layout',
      description: 'Analysis completed with no significant findings',
      location: 'Overall',
      severityScore: 1,
      severityLabel: 'Info',
      justification: 'No visual differences detected',
      recommendation: 'No action needed',
    });
  }

  return { findings, reportId: data.reportId || '', images: data.images };
}

/**
 * Download a generated HTML report by opening it in a new tab
 * or triggering a file download via blob.
 * GET /api/v1/reports/:id/download
 */
export async function downloadReport(reportId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/reports/${reportId}/download`);

  if (!response.ok) {
    throw new Error('Failed to download report');
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;

  // Extract filename from Content-Disposition header if available
  const disposition = response.headers.get('Content-Disposition');
  const filenameMatch = disposition?.match(/filename="?(.+?)"?$/);
  link.download = filenameMatch?.[1] ?? `vqa-report-${reportId}.html`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
