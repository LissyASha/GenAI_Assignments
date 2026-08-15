/**
 * Property 8: Diff engine determinism and completeness
 * Feature: visual-qa-automation, Property 8: Diff engine determinism and completeness
 *
 * Validates: Requirements 5.2, 5.3
 *
 * Properties tested:
 * 1. Determinism: calling computeDiff twice with the same inputs produces identical output
 * 2. Summary completeness: summary counts match classified line counts
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computeDiff } from '../../src/services/diff-engine.js';

/**
 * Custom arbitrary that generates multi-line text for better diff coverage.
 * Produces arrays of short strings joined by newlines.
 */
const multiLineText = fc
  .array(fc.string({ maxLength: 50 }), { maxLength: 20 })
  .map((lines) => lines.join('\n'));

describe('Feature: visual-qa-automation, Property 8: Diff engine determinism and completeness', () => {
  describe('Property 8.1: Determinism', () => {
    it('for any two text strings, computeDiff called twice with the same inputs produces identical output', () => {
      /**
       * Validates: Requirements 5.2
       */
      fc.assert(
        fc.property(multiLineText, multiLineText, (baselineText, currentText) => {
          const result1 = computeDiff(baselineText, currentText);
          const result2 = computeDiff(baselineText, currentText);

          // Deep equality: lines and summary must be identical
          expect(result1).toEqual(result2);
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 8.2: Summary completeness', () => {
    it('for any DiffResult, summary counts equal the count of lines with matching type', () => {
      /**
       * Validates: Requirements 5.3
       */
      fc.assert(
        fc.property(multiLineText, multiLineText, (baselineText, currentText) => {
          const result = computeDiff(baselineText, currentText);

          const addedCount = result.lines.filter((l) => l.type === 'added').length;
          const removedCount = result.lines.filter((l) => l.type === 'removed').length;
          const modifiedCount = result.lines.filter((l) => l.type === 'modified').length;

          expect(result.summary.totalAdded).toBe(addedCount);
          expect(result.summary.totalRemoved).toBe(removedCount);
          expect(result.summary.totalModified).toBe(modifiedCount);
        }),
        { numRuns: 100 }
      );
    });
  });
});
