/**
 * Property 9: Hybrid response merge correctness
 * Feature: visual-qa-automation, Property 9: Hybrid response merge correctness
 *
 * Validates: Requirements 6.2, 6.5
 *
 * Properties tested:
 * 1. For any pair of successful analysis results (pixel and text), the merged response contains:
 *    - pixelDiff with all required fields (diffImagePath, mismatchPercentage, withinThreshold, dimensionAnalysis)
 *    - textDiff with all required fields (baselineText, currentText, diff, skipped)
 *    - executionTimeMs is a non-negative number
 *    - partial is false when both succeed
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { HybridAnalyzer } from '../../src/services/hybrid-analyzer.js';
import type { HybridAnalyzerConfig } from '../../src/services/hybrid-analyzer.js';
import type { PixelComparisonResult } from '../../src/types/index.js';
import type { TextExtractionResult, TextExtractor } from '../../src/services/text-extractor.js';
import type { DiffResult, DiffLine, DiffSummary } from '../../src/types/index.js';

// ─── Mock pixel-comparator module ────────────────────────────────────────────

vi.mock('../../src/services/pixel-comparator.js', () => ({
  compare: vi.fn(),
}));

import { compare } from '../../src/services/pixel-comparator.js';
const mockedCompare = vi.mocked(compare);

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Generates a random DiffLine */
const arbDiffLine: fc.Arbitrary<DiffLine> = fc.record({
  type: fc.constantFrom('added', 'removed', 'unchanged', 'modified') as fc.Arbitrary<DiffLine['type']>,
  lineNumber: fc.nat({ max: 10000 }),
  content: fc.string({ minLength: 0, maxLength: 100 }),
});

/** Generates a random DiffSummary */
const arbDiffSummary: fc.Arbitrary<DiffSummary> = fc.record({
  totalAdded: fc.nat({ max: 500 }),
  totalRemoved: fc.nat({ max: 500 }),
  totalModified: fc.nat({ max: 500 }),
});

/** Generates a random DiffResult */
const arbDiffResult: fc.Arbitrary<DiffResult> = fc.record({
  lines: fc.array(arbDiffLine, { minLength: 0, maxLength: 20 }),
  summary: arbDiffSummary,
});

/** Generates a random PixelComparisonResult */
const arbPixelComparisonResult: fc.Arbitrary<PixelComparisonResult> = fc.record({
  diffImagePath: fc.string({ minLength: 1, maxLength: 200 }),
  mismatchPercentage: fc.double({ min: 0, max: 100, noNaN: true }),
  withinThreshold: fc.boolean(),
  dimensionAnalysis: fc.record({
    baselineWidth: fc.nat({ max: 4096 }),
    baselineHeight: fc.nat({ max: 4096 }),
    currentWidth: fc.nat({ max: 4096 }),
    currentHeight: fc.nat({ max: 4096 }),
    dimensionsMatch: fc.boolean(),
  }),
});

/** Generates a random TextExtractionResult */
const arbTextExtractionResult: fc.Arbitrary<TextExtractionResult> = fc.record({
  baselineText: fc.string({ minLength: 0, maxLength: 200 }),
  currentText: fc.string({ minLength: 0, maxLength: 200 }),
  diff: fc.oneof(arbDiffResult, fc.constant(null)),
  skipped: fc.boolean(),
});

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('Feature: visual-qa-automation, Property 9: Hybrid response merge correctness', () => {
  const defaultConfig: HybridAnalyzerConfig = {
    diffThreshold: 5,
    storagePath: './test-storage',
    analysisTimeoutMs: 30000,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('merged response contains pixelDiff, textDiff with all required fields, non-negative executionTimeMs, and partial=false when both succeed', async () => {
    /**
     * Validates: Requirements 6.2, 6.5
     */
    await fc.assert(
      fc.asyncProperty(
        arbPixelComparisonResult,
        arbTextExtractionResult,
        async (pixelResult, textResult) => {
          // Arrange: mock both analyses to succeed with generated results
          mockedCompare.mockResolvedValue(pixelResult);

          const mockTextExtractor: TextExtractor = {
            extractFromPair: vi.fn().mockResolvedValue(textResult),
          } as unknown as TextExtractor;

          const analyzer = new HybridAnalyzer(defaultConfig, mockTextExtractor);

          // Act
          const result = await analyzer.analyze('/baseline.png', '/current.png');

          // Assert: pixelDiff contains all required fields
          expect(result.pixelDiff).not.toBeNull();
          expect(result.pixelDiff).toHaveProperty('diffImagePath');
          expect(result.pixelDiff).toHaveProperty('mismatchPercentage');
          expect(result.pixelDiff).toHaveProperty('withinThreshold');
          expect(result.pixelDiff).toHaveProperty('dimensionAnalysis');

          // Verify pixelDiff field values match mock
          expect(result.pixelDiff!.diffImagePath).toBe(pixelResult.diffImagePath);
          expect(result.pixelDiff!.mismatchPercentage).toBe(pixelResult.mismatchPercentage);
          expect(result.pixelDiff!.withinThreshold).toBe(pixelResult.withinThreshold);
          expect(result.pixelDiff!.dimensionAnalysis).toEqual(pixelResult.dimensionAnalysis);

          // Assert: textDiff contains all required fields
          expect(result.textDiff).not.toBeNull();
          expect(result.textDiff).toHaveProperty('baselineText');
          expect(result.textDiff).toHaveProperty('currentText');
          expect(result.textDiff).toHaveProperty('diff');
          expect(result.textDiff).toHaveProperty('skipped');

          // Verify textDiff field values match mock
          expect(result.textDiff!.baselineText).toBe(textResult.baselineText);
          expect(result.textDiff!.currentText).toBe(textResult.currentText);
          expect(result.textDiff!.diff).toEqual(textResult.diff);
          expect(result.textDiff!.skipped).toBe(textResult.skipped);

          // Assert: executionTimeMs is a non-negative number
          expect(typeof result.executionTimeMs).toBe('number');
          expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(result.executionTimeMs)).toBe(true);

          // Assert: partial is false when both succeed
          expect(result.partial).toBe(false);

          // Assert: no errors array when both succeed
          expect(result.errors).toBeUndefined();
        }
      ),
      { numRuns: 100 }
    );
  });
});
