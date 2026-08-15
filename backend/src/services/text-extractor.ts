/**
 * Text Extractor - Extracts text from image pairs and computes diffs.
 *
 * Uses the VisionService for OCR text extraction from both baseline and current
 * images, then delegates to the DiffEngine for deterministic text comparison.
 *
 * Requirements: 5.1, 5.5, 5.6
 */

import { readFile } from 'node:fs/promises';
import type { VisionService } from './vision-service.js';
import { computeDiff } from './diff-engine.js';
import type { DiffResult } from '../types/index.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TextExtractionResult {
  baselineText: string;
  currentText: string;
  diff: DiffResult | null;
  skipped: boolean;
}

export interface TextExtractionError {
  code: string;
  message: string;
  provider: string;
  failedImage: 'baseline' | 'current';
}

// ─── TextExtractor Class ─────────────────────────────────────────────────────

export class TextExtractor {
  private readonly visionService: VisionService;

  constructor(visionService: VisionService) {
    this.visionService = visionService;
  }

  /**
   * Extracts text from both baseline and current images, then computes a diff.
   *
   * - Reads both images from disk
   * - Calls VisionService.extractText() for each
   * - If either extraction fails: throws an error identifying which image failed
   * - If both texts are empty: returns result with skipped=true and diff=null
   * - If at least one has text: computes diff and returns full result
   *
   * @throws TextExtractionError with code VISION_API_ERROR (502) identifying which image failed
   */
  async extractFromPair(baselinePath: string, currentPath: string): Promise<TextExtractionResult> {
    // Read both image files from disk
    const [baselineBuffer, currentBuffer] = await Promise.all([
      readFile(baselinePath),
      readFile(currentPath),
    ]);

    // Extract text from baseline image
    let baselineText: string;
    try {
      baselineText = await this.visionService.extractText(baselineBuffer, baselinePath);
    } catch (error: unknown) {
      const extractionError: TextExtractionError = {
        code: 'VISION_API_ERROR',
        message: `Text extraction failed for baseline image: ${getErrorMessage(error)}`,
        provider: getErrorProvider(error),
        failedImage: 'baseline',
      };
      throw extractionError;
    }

    // Extract text from current image
    let currentText: string;
    try {
      currentText = await this.visionService.extractText(currentBuffer, currentPath);
    } catch (error: unknown) {
      const extractionError: TextExtractionError = {
        code: 'VISION_API_ERROR',
        message: `Text extraction failed for current image: ${getErrorMessage(error)}`,
        provider: getErrorProvider(error),
        failedImage: 'current',
      };
      throw extractionError;
    }

    // If both texts are empty, skip diff
    if (baselineText === '' && currentText === '') {
      return {
        baselineText: '',
        currentText: '',
        diff: null,
        skipped: true,
      };
    }

    // At least one has text — compute diff
    const diff = computeDiff(baselineText, currentText);

    return {
      baselineText,
      currentText,
      diff,
      skipped: false,
    };
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return (error as { message: string }).message;
  }
  return String(error);
}

function getErrorProvider(error: unknown): string {
  if (error && typeof error === 'object' && 'provider' in error) {
    return (error as { provider: string }).provider;
  }
  return 'unknown';
}

// ─── Factory ─────────────────────────────────────────────────────────────────

/**
 * Factory function that creates a TextExtractor instance with the given VisionService.
 */
export function createTextExtractor(visionService: VisionService): TextExtractor {
  return new TextExtractor(visionService);
}
