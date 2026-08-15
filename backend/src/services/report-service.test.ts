/**
 * Unit tests for ReportService.
 *
 * Tests severity scoring orchestration, score clamping, finding preservation,
 * error handling (timeout and API errors), and justification/recommendation inclusion.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6
 */

import { describe, it, expect, vi } from 'vitest';
import { ReportService } from './report-service.js';
import type { LLMTextAdapter, ScoringInput, ScoringOutput } from '../adapters/llm-interface.js';

/** Creates a mock adapter with configurable behavior. */
function createMockAdapter(
  impl?: (input: ScoringInput) => Promise<ScoringOutput>
): LLMTextAdapter {
  return {
    generateScoring: impl ?? vi.fn(),
  };
}

/** Sample findings for testing. */
const sampleFindings = [
  { category: 'layout', description: 'Header misaligned', location: 'header section' },
  { category: 'spacing', description: 'Extra padding on button', location: 'footer' },
  { category: 'colour_contrast', description: 'Low contrast text', location: 'sidebar' },
];

describe('ReportService', () => {
  describe('scoreFindings', () => {
    it('returns scored findings matching input count', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          severityScore: 4,
          severityLabel: 'High',
          justification: 'Significant visual issue',
          recommendation: 'Fix alignment',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      expect(results).toHaveLength(sampleFindings.length);
    });

    it('returns empty array for empty input', async () => {
      const adapter = createMockAdapter(async () => ({ scoredFindings: [] }));
      const service = new ReportService(adapter);

      const results = await service.scoreFindings([]);
      expect(results).toEqual([]);
    });

    it('clamps scores below 1 to 1', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          severityScore: -2,
          severityLabel: 'Info',
          justification: 'Minor issue',
          recommendation: 'No action needed',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      for (const result of results) {
        expect(result.severityScore).toBe(1);
        expect(result.severityLabel).toBe('Info');
      }
    });

    it('clamps scores above 5 to 5', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          severityScore: 10,
          severityLabel: 'Critical',
          justification: 'Very severe',
          recommendation: 'Fix immediately',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      for (const result of results) {
        expect(result.severityScore).toBe(5);
        expect(result.severityLabel).toBe('Critical');
      }
    });

    it('rounds fractional scores to nearest integer', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f, i) => ({
          ...f,
          severityScore: [2.3, 3.7, 4.5][i],
          severityLabel: 'Medium',
          justification: 'Test justification',
          recommendation: 'Test recommendation',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      expect(results[0].severityScore).toBe(2);
      expect(results[1].severityScore).toBe(4);
      expect(results[2].severityScore).toBe(5);
    });

    it('maps scores to correct severity labels', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f, i) => ({
          ...f,
          severityScore: i + 1,
          severityLabel: 'placeholder',
          justification: 'Test',
          recommendation: 'Test',
        })),
      }));

      const service = new ReportService(adapter);
      const findings = [
        { category: 'a', description: 'a', location: 'a' },
        { category: 'b', description: 'b', location: 'b' },
        { category: 'c', description: 'c', location: 'c' },
        { category: 'd', description: 'd', location: 'd' },
        { category: 'e', description: 'e', location: 'e' },
      ];

      const adapterForLabels = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f, i) => ({
          ...f,
          severityScore: i + 1,
          severityLabel: 'placeholder',
          justification: 'Test',
          recommendation: 'Test',
        })),
      }));

      const serviceForLabels = new ReportService(adapterForLabels);
      const results = await serviceForLabels.scoreFindings(findings);

      expect(results[0].severityLabel).toBe('Info');
      expect(results[1].severityLabel).toBe('Low');
      expect(results[2].severityLabel).toBe('Medium');
      expect(results[3].severityLabel).toBe('High');
      expect(results[4].severityLabel).toBe('Critical');
    });

    it('preserves original finding data (category, description, location)', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          category: 'MODIFIED',
          description: 'MODIFIED',
          location: 'MODIFIED',
          severityScore: 3,
          severityLabel: 'Medium',
          justification: 'Test',
          recommendation: 'Test',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      // Service should use original input values, not adapter's potentially modified values
      expect(results[0].category).toBe('layout');
      expect(results[0].description).toBe('Header misaligned');
      expect(results[0].location).toBe('header section');
    });

    it('fills in dropped findings with default score 3 (Medium)', async () => {
      // Adapter returns fewer results than input
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: [
          {
            ...input.findings[0],
            severityScore: 4,
            severityLabel: 'High',
            justification: 'Only scored first finding',
            recommendation: 'Fix it',
          },
        ],
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      // Output must match input length
      expect(results).toHaveLength(3);

      // First finding was scored
      expect(results[0].severityScore).toBe(4);

      // Remaining findings get default score 3
      expect(results[1].severityScore).toBe(3);
      expect(results[1].severityLabel).toBe('Medium');
      expect(results[2].severityScore).toBe(3);
      expect(results[2].severityLabel).toBe('Medium');
    });

    it('includes justification and recommendation for each finding', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          severityScore: 3,
          severityLabel: 'Medium',
          justification: 'This is a visible layout issue',
          recommendation: 'Adjust CSS margin values',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      for (const result of results) {
        expect(result.justification).toBe('This is a visible layout issue');
        expect(result.recommendation).toBe('Adjust CSS margin values');
        expect(result.justification.length).toBeGreaterThan(0);
        expect(result.recommendation.length).toBeGreaterThan(0);
      }
    });

    it('provides default justification/recommendation when adapter returns empty strings', async () => {
      const adapter = createMockAdapter(async (input) => ({
        scoredFindings: input.findings.map((f) => ({
          ...f,
          severityScore: 2,
          severityLabel: 'Low',
          justification: '',
          recommendation: '',
        })),
      }));

      const service = new ReportService(adapter);
      const results = await service.scoreFindings(sampleFindings);

      for (const result of results) {
        expect(result.justification.length).toBeGreaterThan(0);
        expect(result.recommendation.length).toBeGreaterThan(0);
      }
    });
  });

  describe('error handling', () => {
    it('throws LLMError with REPORT_API_TIMEOUT on AbortError', async () => {
      const adapter = createMockAdapter(async () => {
        const error = new Error('The operation was aborted');
        error.name = 'AbortError';
        throw error;
      });

      const service = new ReportService(adapter);

      try {
        await service.scoreFindings(sampleFindings);
        expect.fail('Expected an error to be thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_TIMEOUT');
        expect(llmError.provider).toBe('groq');
      }
    });

    it('throws LLMError with REPORT_API_ERROR on generic errors', async () => {
      const adapter = createMockAdapter(async () => {
        throw new Error('502 Bad Gateway');
      });

      const service = new ReportService(adapter);

      try {
        await service.scoreFindings(sampleFindings);
        expect.fail('Expected an error to be thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_ERROR');
        expect(llmError.message).toBe('502 Bad Gateway');
        expect(llmError.provider).toBe('groq');
      }
    });

    it('re-throws LLMError from adapter as-is', async () => {
      const adapter = createMockAdapter(async () => {
        throw {
          code: 'REPORT_API_TIMEOUT',
          message: 'Request to groq timed out',
          provider: 'groq',
        };
      });

      const service = new ReportService(adapter);

      try {
        await service.scoreFindings(sampleFindings);
        expect.fail('Expected an error to be thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_TIMEOUT');
        expect(llmError.message).toBe('Request to groq timed out');
        expect(llmError.provider).toBe('groq');
      }
    });

    it('handles non-Error thrown values', async () => {
      const adapter = createMockAdapter(async () => {
        throw 'unexpected string error';
      });

      const service = new ReportService(adapter);

      try {
        await service.scoreFindings(sampleFindings);
        expect.fail('Expected an error to be thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_ERROR');
        expect(llmError.message).toBe('unexpected string error');
        expect(llmError.provider).toBe('groq');
      }
    });
  });
});
