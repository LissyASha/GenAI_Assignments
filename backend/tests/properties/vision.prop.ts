/**
 * Property 6: Vision findings structure
 * Feature: visual-qa-automation, Property 6: Vision findings structure
 *
 * Validates: Requirements 3.2, 3.3
 *
 * Properties tested:
 * 1. For any valid adapter response containing exactly 6 findings (one per category),
 *    VisionService.analyzeImage returns exactly 6 findings
 * 2. Each finding has a valid category, a status ('pass' or 'fail'), and an issues array
 *    where each issue has non-empty description and location strings
 * 3. All 6 categories are represented exactly once in the response
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { VisionService } from '../../src/services/vision-service.js';
import type { LLMVisionAdapter, VisionInput, VisionOutput, TextOutput } from '../../src/adapters/llm-interface.js';
import type { VisionFinding, VisionIssue, ChecklistCategory } from '../../src/types/index.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const ALL_CATEGORIES: ChecklistCategory[] = [
  'layout',
  'alignment',
  'text_readability',
  'spacing',
  'colour_contrast',
  'missing_extra_elements',
];

// ─── Arbitraries ─────────────────────────────────────────────────────────────

// Arbitrary for a non-empty string (for description and location)
const nonEmptyStringArb = fc.string({ minLength: 1, maxLength: 100 });

// Arbitrary for a single VisionIssue
const visionIssueArb: fc.Arbitrary<VisionIssue> = fc.record({
  description: nonEmptyStringArb,
  location: nonEmptyStringArb,
});

// Arbitrary for status
const statusArb = fc.constantFrom('pass' as const, 'fail' as const);

// Arbitrary for an array of issues (0–5 per finding)
const issuesArb = fc.array(visionIssueArb, { minLength: 0, maxLength: 5 });

/**
 * Generates exactly 6 findings, one per category, with random status and issues.
 * The categories are shuffled to test that order doesn't matter.
 */
const sixFindingsArb: fc.Arbitrary<VisionFinding[]> = fc
  .tuple(
    // Generate 6 statuses
    fc.tuple(statusArb, statusArb, statusArb, statusArb, statusArb, statusArb),
    // Generate 6 issue arrays
    fc.tuple(issuesArb, issuesArb, issuesArb, issuesArb, issuesArb, issuesArb),
    // A shuffled index order
    fc.shuffledSubarray([0, 1, 2, 3, 4, 5], { minLength: 6, maxLength: 6 })
  )
  .map(([statuses, issueArrays, order]) =>
    order.map((idx, i) => ({
      category: ALL_CATEGORIES[idx],
      status: statuses[i],
      issues: issueArrays[i],
    }))
  );

// ─── Mock Adapter ────────────────────────────────────────────────────────────

function createMockAdapter(findings: VisionFinding[]): LLMVisionAdapter {
  return {
    analyzeImage: async (_input: VisionInput): Promise<VisionOutput> => ({
      findings,
    }),
    extractText: async (_input: VisionInput): Promise<TextOutput> => ({
      text: '',
    }),
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('Feature: visual-qa-automation, Property 6: Vision findings structure', () => {
  const dummyBuffer = Buffer.from('dummy-image-data');
  const dummyPath = '/test/image.png';

  describe('Property 6.1: VisionService.analyzeImage returns exactly 6 findings', () => {
    it('for any valid adapter response with 6 findings, the service returns exactly 6 findings', async () => {
      /**
       * Validates: Requirements 3.2, 3.3
       */
      await fc.assert(
        fc.asyncProperty(sixFindingsArb, async (findings) => {
          const adapter = createMockAdapter(findings);
          const service = new VisionService(adapter);

          const result = await service.analyzeImage(dummyBuffer, dummyPath);

          expect(result).toHaveLength(6);
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 6.2: Each finding has valid category, status, and issues structure', () => {
    it('each finding has a valid ChecklistCategory, pass/fail status, and issues with non-empty description and location', async () => {
      /**
       * Validates: Requirements 3.2, 3.3
       */
      await fc.assert(
        fc.asyncProperty(sixFindingsArb, async (findings) => {
          const adapter = createMockAdapter(findings);
          const service = new VisionService(adapter);

          const result = await service.analyzeImage(dummyBuffer, dummyPath);

          for (const finding of result) {
            // Category must be one of the 6 valid values
            expect(ALL_CATEGORIES).toContain(finding.category);

            // Status must be 'pass' or 'fail'
            expect(['pass', 'fail']).toContain(finding.status);

            // Issues must be an array
            expect(Array.isArray(finding.issues)).toBe(true);

            // Each issue must have non-empty description and location
            for (const issue of finding.issues) {
              expect(typeof issue.description).toBe('string');
              expect(issue.description.length).toBeGreaterThan(0);
              expect(typeof issue.location).toBe('string');
              expect(issue.location.length).toBeGreaterThan(0);
            }
          }
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 6.3: All 6 categories are represented exactly once', () => {
    it('the returned findings cover all 6 categories with no duplicates', async () => {
      /**
       * Validates: Requirements 3.2, 3.3
       */
      await fc.assert(
        fc.asyncProperty(sixFindingsArb, async (findings) => {
          const adapter = createMockAdapter(findings);
          const service = new VisionService(adapter);

          const result = await service.analyzeImage(dummyBuffer, dummyPath);

          const categories = result.map((f) => f.category);
          const uniqueCategories = new Set(categories);

          // Exactly 6 unique categories
          expect(uniqueCategories.size).toBe(6);

          // All expected categories are present
          for (const cat of ALL_CATEGORIES) {
            expect(uniqueCategories.has(cat)).toBe(true);
          }
        }),
        { numRuns: 100 }
      );
    });
  });
});
