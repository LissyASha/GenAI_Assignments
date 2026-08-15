/**
 * Hybrid Analyzer - Orchestrates concurrent pixel and text analysis.
 *
 * Executes Pixel_Comparator and Text_Extractor concurrently using Promise.allSettled,
 * merges successful results into a unified response, and handles partial/full failures.
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */

import { compare } from './pixel-comparator.js';
import type { TextExtractor } from './text-extractor.js';
import type { PixelComparisonResult } from '../types/index.js';
import type { TextExtractionResult } from './text-extractor.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface HybridAnalyzerConfig {
  diffThreshold: number;
  storagePath: string;
  analysisTimeoutMs: number;
}

export interface HybridAnalysisError {
  analysis: 'pixel' | 'text';
  message: string;
}

export interface HybridAnalysisResult {
  pixelDiff: PixelComparisonResult | null;
  textDiff: TextExtractionResult | null;
  executionTimeMs: number;
  partial: boolean;
  errors?: HybridAnalysisError[];
}

export class BothAnalysesFailedError extends Error {
  public readonly errors: HybridAnalysisError[];

  constructor(errors: HybridAnalysisError[]) {
    super('Both pixel and text analyses failed');
    this.name = 'BothAnalysesFailedError';
    this.errors = errors;
  }
}

// ─── HybridAnalyzer Class ────────────────────────────────────────────────────

export class HybridAnalyzer {
  private readonly config: HybridAnalyzerConfig;
  private readonly textExtractor: TextExtractor;

  constructor(config: HybridAnalyzerConfig, textExtractor: TextExtractor) {
    this.config = config;
    this.textExtractor = textExtractor;
  }

  /**
   * Runs pixel comparison and text extraction concurrently on the same image pair.
   *
   * - Both succeed → full result with pixelDiff and textDiff, partial: false
   * - One succeeds, one fails → partial result with partial: true and errors array
   * - Both fail → throws BothAnalysesFailedError (maps to HTTP 502 upstream)
   *
   * @throws BothAnalysesFailedError when both analyses fail
   */
  async analyze(baselinePath: string, currentPath: string): Promise<HybridAnalysisResult> {
    const startTime = Date.now();

    // Create timeout-wrapped promises for each analysis
    const pixelPromise = this.withTimeout(
      compare(baselinePath, currentPath, {
        diffThreshold: this.config.diffThreshold,
        storagePath: this.config.storagePath,
      }),
      'pixel'
    );

    const textPromise = this.withTimeout(
      this.textExtractor.extractFromPair(baselinePath, currentPath),
      'text'
    );

    // Execute both concurrently
    const [pixelResult, textResult] = await Promise.allSettled([pixelPromise, textPromise]);

    const executionTimeMs = Date.now() - startTime;

    // Extract results and errors
    const pixelDiff = pixelResult.status === 'fulfilled' ? pixelResult.value : null;
    const textDiff = textResult.status === 'fulfilled' ? textResult.value : null;

    const errors: HybridAnalysisError[] = [];

    if (pixelResult.status === 'rejected') {
      errors.push({
        analysis: 'pixel',
        message: getErrorMessage(pixelResult.reason),
      });
    }

    if (textResult.status === 'rejected') {
      errors.push({
        analysis: 'text',
        message: getErrorMessage(textResult.reason),
      });
    }

    // Both failed → throw error (maps to HTTP 502)
    if (pixelDiff === null && textDiff === null) {
      throw new BothAnalysesFailedError(errors);
    }

    // Build response
    const result: HybridAnalysisResult = {
      pixelDiff,
      textDiff,
      executionTimeMs,
      partial: errors.length > 0,
    };

    if (errors.length > 0) {
      result.errors = errors;
    }

    return result;
  }

  /**
   * Wraps a promise with a timeout. Rejects if the analysis exceeds the configured timeout.
   */
  private withTimeout<T>(promise: Promise<T>, analysisType: 'pixel' | 'text'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${analysisType} analysis timed out after ${this.config.analysisTimeoutMs}ms`));
      }, this.config.analysisTimeoutMs);

      promise
        .then((value) => {
          clearTimeout(timer);
          resolve(value);
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(error);
        });
    });
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return (error as { message: string }).message;
  }
  return String(error);
}

// ─── Factory ─────────────────────────────────────────────────────────────────

/**
 * Factory function that creates a HybridAnalyzer instance with the given dependencies.
 */
export function createHybridAnalyzer(
  config: HybridAnalyzerConfig,
  textExtractor: TextExtractor
): HybridAnalyzer {
  return new HybridAnalyzer(config, textExtractor);
}
