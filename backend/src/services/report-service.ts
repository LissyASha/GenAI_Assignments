/**
 * Report Service - Orchestrates severity scoring via LLM text adapter.
 *
 * Sends analysis findings to the Groq adapter for severity scoring,
 * clamps scores to [1, 5], ensures no findings are dropped, and
 * handles API errors and timeouts.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6
 */

import type { ScoredFinding, LLMError } from '../types/index.js';
import type { LLMTextAdapter, ScoringInput } from '../adapters/llm-interface.js';
import { GroqAdapter } from '../adapters/groq-adapter.js';
import { config } from '../config/index.js';

/** Input finding structure before scoring. */
export interface FindingInput {
  category: string;
  description: string;
  location: string;
}

/** Severity label mapping from numeric score. */
const SEVERITY_LABELS: Record<number, string> = {
  1: 'Info',
  2: 'Low',
  3: 'Medium',
  4: 'High',
  5: 'Critical',
};

/**
 * Clamps a severity score to the [1, 5] integer range.
 */
function clampScore(score: number): number {
  return Math.min(5, Math.max(1, Math.round(score)));
}

/**
 * Maps a numeric severity score (1–5) to its label.
 */
function getSeverityLabel(score: number): string {
  return SEVERITY_LABELS[score] || 'Medium';
}

/**
 * ReportService orchestrates the severity scoring of analysis findings.
 * Uses dependency injection to accept any LLMTextAdapter implementation.
 */
export class ReportService {
  private readonly adapter: LLMTextAdapter;

  constructor(adapter: LLMTextAdapter) {
    this.adapter = adapter;
  }

  /**
   * Scores an array of findings using the LLM adapter.
   *
   * Guarantees:
   * - Output length always equals input length (no findings dropped)
   * - All severity scores are clamped to [1, 5]
   * - Each scored finding includes justification and recommendation
   * - AbortError → LLMError with REPORT_API_TIMEOUT code
   * - Other errors → LLMError with REPORT_API_ERROR code
   */
  async scoreFindings(findings: FindingInput[]): Promise<ScoredFinding[]> {
    if (findings.length === 0) {
      return [];
    }

    const scoringInput: ScoringInput = { findings };

    try {
      const output = await this.adapter.generateScoring(scoringInput);
      return this.reconcileFindings(findings, output.scoredFindings);
    } catch (error: unknown) {
      throw this.translateError(error);
    }
  }

  /**
   * Reconciles adapter output with input findings to ensure:
   * - No findings are dropped (output.length === input.length)
   * - Scores are clamped to [1, 5]
   * - Justification and recommendation strings are always present
   */
  private reconcileFindings(
    inputs: FindingInput[],
    scored: Array<{
      category: string;
      description: string;
      location: string;
      severityScore: number;
      severityLabel: string;
      justification: string;
      recommendation: string;
    }>
  ): ScoredFinding[] {
    return inputs.map((input, index) => {
      const match = scored[index];

      if (match) {
        const clamped = clampScore(match.severityScore);
        return {
          category: input.category,
          description: input.description,
          location: input.location,
          severityScore: clamped,
          severityLabel: getSeverityLabel(clamped),
          justification: match.justification || 'Severity assigned based on visual impact assessment',
          recommendation: match.recommendation || 'Review and address the identified issue',
        };
      }

      // Finding was dropped by adapter — add back with default score 3
      return {
        category: input.category,
        description: input.description,
        location: input.location,
        severityScore: 3,
        severityLabel: 'Medium',
        justification: 'Default severity assigned — finding was not scored by LLM',
        recommendation: 'Review and address the identified issue',
      };
    });
  }

  /**
   * Translates errors into LLMError format with appropriate codes.
   * - AbortError → REPORT_API_TIMEOUT (504 equivalent)
   * - Other errors → REPORT_API_ERROR (502 equivalent)
   */
  private translateError(error: unknown): LLMError {
    // If it's already an LLMError from the adapter, re-throw as-is
    if (this.isLLMError(error)) {
      return error;
    }

    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        return {
          code: 'REPORT_API_TIMEOUT',
          message: `Report scoring request timed out`,
          provider: 'groq',
        };
      }

      return {
        code: 'REPORT_API_ERROR',
        message: error.message,
        provider: 'groq',
      };
    }

    return {
      code: 'REPORT_API_ERROR',
      message: String(error),
      provider: 'groq',
    };
  }

  /**
   * Type guard to check if an error is already an LLMError.
   */
  private isLLMError(error: unknown): error is LLMError {
    return (
      error !== null &&
      typeof error === 'object' &&
      'code' in error &&
      'message' in error &&
      'provider' in error
    );
  }
}

/**
 * Factory function to create a ReportService with the default Groq adapter.
 * Uses configuration from the application config.
 */
export function createReportService(): ReportService {
  const adapter = new GroqAdapter({
    apiUrl: config.report.apiUrl,
    apiKey: config.report.apiKey,
    modelName: config.report.modelName,
    timeoutMs: config.report.timeoutMs,
  });

  return new ReportService(adapter);
}
