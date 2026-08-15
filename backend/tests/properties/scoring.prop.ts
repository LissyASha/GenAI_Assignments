/**
 * Property 11: Findings count preservation
 * Feature: visual-qa-automation, Property 11: Findings count preservation
 *
 * Validates: Requirements 7.4
 *
 * Properties tested:
 * 1. For any input findings array of length N (0 to 50), the output scored findings array has exactly N items
 * 2. Each scored finding in the output has a non-empty justification string
 * 3. No findings are dropped or duplicated during scoring
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ReportService, FindingInput } from '../../src/services/report-service.js';
import type { LLMTextAdapter, ScoringInput, ScoringOutput } from '../../src/adapters/llm-interface.js';

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Arbitrary for a single FindingInput */
const findingInputArb: fc.Arbitrary<FindingInput> = fc.record({
  category: fc.constantFrom('layout', 'alignment', 'text_readability', 'spacing', 'colour_contrast', 'missing_extra_elements'),
  description: fc.string({ minLength: 1, maxLength: 200 }),
  location: fc.string({ minLength: 1, maxLength: 100 }),
});

/** Arbitrary for a findings array of length 0 to 50 */
const findingsArrayArb: fc.Arbitrary<FindingInput[]> = fc.array(findingInputArb, { minLength: 0, maxLength: 50 });

// ─── Mock Adapter Factories ──────────────────────────────────────────────────

/**
 * Creates a mock LLMTextAdapter that returns scored findings matching the input count.
 * Simulates a well-behaved LLM that scores every input finding.
 */
function createFullResponseAdapter(): LLMTextAdapter {
  return {
    async generateScoring(input: ScoringInput): Promise<ScoringOutput> {
      return {
        scoredFindings: input.findings.map((f) => ({
          category: f.category,
          description: f.description,
          location: f.location,
          severityScore: Math.floor(Math.random() * 5) + 1,
          severityLabel: 'Medium',
          justification: `Scored based on visual impact of ${f.category}`,
          recommendation: `Address the ${f.category} issue`,
        })),
      };
    },
  };
}

/**
 * Creates a mock LLMTextAdapter that returns fewer findings than input (simulates dropped findings).
 * The ReportService should reconcile and restore dropped findings.
 */
function createPartialResponseAdapter(dropCount: number): LLMTextAdapter {
  return {
    async generateScoring(input: ScoringInput): Promise<ScoringOutput> {
      const partial = input.findings.slice(0, Math.max(0, input.findings.length - dropCount));
      return {
        scoredFindings: partial.map((f) => ({
          category: f.category,
          description: f.description,
          location: f.location,
          severityScore: 3,
          severityLabel: 'Medium',
          justification: `Assessed ${f.category} severity`,
          recommendation: `Fix ${f.category} issue`,
        })),
      };
    },
  };
}

/**
 * Creates a mock LLMTextAdapter that returns findings with empty justifications.
 * The ReportService should provide default justifications.
 */
function createEmptyJustificationAdapter(): LLMTextAdapter {
  return {
    async generateScoring(input: ScoringInput): Promise<ScoringOutput> {
      return {
        scoredFindings: input.findings.map((f) => ({
          category: f.category,
          description: f.description,
          location: f.location,
          severityScore: 2,
          severityLabel: 'Low',
          justification: '',
          recommendation: '',
        })),
      };
    },
  };
}

// ─── Property Tests ──────────────────────────────────────────────────────────

describe('Feature: visual-qa-automation, Property 11: Findings count preservation', () => {
  describe('Property 11.1: Output length always equals input length', () => {
    it('for any findings array of length N (0–50), scoreFindings returns exactly N scored items', async () => {
      /**
       * Validates: Requirements 7.4
       */
      const adapter = createFullResponseAdapter();
      const service = new ReportService(adapter);

      await fc.assert(
        fc.asyncProperty(
          findingsArrayArb,
          async (findings) => {
            const result = await service.scoreFindings(findings);
            expect(result).toHaveLength(findings.length);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 11.2: Every scored finding has a non-empty justification', () => {
    it('for any findings array, all output items include a non-empty justification string', async () => {
      /**
       * Validates: Requirements 7.4
       */
      const adapter = createFullResponseAdapter();
      const service = new ReportService(adapter);

      await fc.assert(
        fc.asyncProperty(
          findingsArrayArb,
          async (findings) => {
            const result = await service.scoreFindings(findings);
            for (const scored of result) {
              expect(typeof scored.justification).toBe('string');
              expect(scored.justification.length).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 11.3: Dropped findings are reconciled back to input length', () => {
    it('when the adapter drops findings, the service reconciles output to match input length', async () => {
      /**
       * Validates: Requirements 7.4
       */
      await fc.assert(
        fc.asyncProperty(
          findingsArrayArb,
          fc.integer({ min: 1, max: 10 }),
          async (findings, dropCount) => {
            const adapter = createPartialResponseAdapter(dropCount);
            const service = new ReportService(adapter);

            const result = await service.scoreFindings(findings);

            // Output length must always match input length
            expect(result).toHaveLength(findings.length);

            // All reconciled items must have non-empty justification
            for (const scored of result) {
              expect(typeof scored.justification).toBe('string');
              expect(scored.justification.length).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 11.4: Empty justifications from adapter are replaced with defaults', () => {
    it('when adapter returns empty justification, service provides a non-empty default', async () => {
      /**
       * Validates: Requirements 7.4
       */
      const adapter = createEmptyJustificationAdapter();
      const service = new ReportService(adapter);

      await fc.assert(
        fc.asyncProperty(
          fc.array(findingInputArb, { minLength: 1, maxLength: 50 }),
          async (findings) => {
            const result = await service.scoreFindings(findings);

            expect(result).toHaveLength(findings.length);
            for (const scored of result) {
              expect(typeof scored.justification).toBe('string');
              expect(scored.justification.length).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});


// ─── Property 10: Severity score clamping ────────────────────────────────────

/**
 * Creates a mock LLM adapter that returns a specific severity score
 * for all findings, simulating any raw score value from the LLM.
 */
function createFixedScoreAdapter(scoreToReturn: number): LLMTextAdapter {
  return {
    async generateScoring(input: ScoringInput): Promise<ScoringOutput> {
      return {
        scoredFindings: input.findings.map((f) => ({
          category: f.category,
          description: f.description,
          location: f.location,
          severityScore: scoreToReturn,
          severityLabel: 'Mock',
          justification: 'Mock justification for scoring',
          recommendation: 'Mock recommendation for scoring',
        })),
      };
    },
  };
}

/** Arbitrary for score values covering the full numeric range including edge cases */
const extremeScoreArb = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }),
  fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(-Infinity, Infinity, 0, -0, 0.5, 4.9, 5.1, -0.001, 1000000)
);

describe('Feature: visual-qa-automation, Property 10: Severity score clamping', () => {
  it('for any numeric score returned by the adapter, the output severity score is an integer in [1, 5]', async () => {
    /**
     * Validates: Requirements 7.3
     */
    await fc.assert(
      fc.asyncProperty(
        extremeScoreArb,
        findingInputArb,
        async (rawScore, finding) => {
          const adapter = createFixedScoreAdapter(rawScore);
          const service = new ReportService(adapter);

          const results = await service.scoreFindings([finding]);

          expect(results).toHaveLength(1);
          const scored = results[0];

          // Score must be an integer in [1, 5]
          expect(scored.severityScore).toBeGreaterThanOrEqual(1);
          expect(scored.severityScore).toBeLessThanOrEqual(5);
          expect(Number.isInteger(scored.severityScore)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('scores below 1 are clamped up to 1', async () => {
    /**
     * Validates: Requirements 7.3
     */
    await fc.assert(
      fc.asyncProperty(
        fc.double({ min: -1e6, max: 0.4999, noNaN: true, noDefaultInfinity: true }),
        findingInputArb,
        async (rawScore, finding) => {
          const adapter = createFixedScoreAdapter(rawScore);
          const service = new ReportService(adapter);

          const results = await service.scoreFindings([finding]);
          expect(results[0].severityScore).toBe(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('scores above 5 are clamped down to 5', async () => {
    /**
     * Validates: Requirements 7.3
     */
    await fc.assert(
      fc.asyncProperty(
        fc.double({ min: 5.5, max: 1e6, noNaN: true, noDefaultInfinity: true }),
        findingInputArb,
        async (rawScore, finding) => {
          const adapter = createFixedScoreAdapter(rawScore);
          const service = new ReportService(adapter);

          const results = await service.scoreFindings([finding]);
          expect(results[0].severityScore).toBe(5);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('scores within [1, 5] are rounded to the nearest integer', async () => {
    /**
     * Validates: Requirements 7.3
     */
    await fc.assert(
      fc.asyncProperty(
        fc.double({ min: 1, max: 5, noNaN: true, noDefaultInfinity: true }),
        findingInputArb,
        async (rawScore, finding) => {
          const adapter = createFixedScoreAdapter(rawScore);
          const service = new ReportService(adapter);

          const results = await service.scoreFindings([finding]);
          const expected = Math.min(5, Math.max(1, Math.round(rawScore)));

          expect(results[0].severityScore).toBe(expected);
          expect(Number.isInteger(results[0].severityScore)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});
