/**
 * Groq adapter implementing LLMTextAdapter.
 *
 * Handles severity scoring and recommendation generation via the Groq API.
 * Configured via REPORT_* environment variables.
 * Uses AbortController with setTimeout for timeout enforcement.
 *
 * Requirements: 12.3, 12.4, 12.6, 12.7
 */

import type { LLMError } from '../types/index.js';
import type {
  LLMTextAdapter,
  LLMAdapterConfig,
  ScoringInput,
  ScoringOutput,
} from './llm-interface.js';
import { translateToLLMError } from './llm-interface.js';

export class GroqAdapter implements LLMTextAdapter {
  private readonly config: LLMAdapterConfig;

  constructor(config: LLMAdapterConfig) {
    this.config = config;
  }

  /**
   * Sends analysis findings to Groq for severity scoring and recommendation generation.
   * Returns scored findings with severity scores clamped to [1, 5].
   */
  async generateScoring(input: ScoringInput): Promise<ScoringOutput> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(this.config.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.modelName,
          messages: [
            {
              role: 'system',
              content: `You are a QA severity scoring assistant. For each finding, assign a severity score from 1 to 5:
1 = Info (cosmetic, no functional impact)
2 = Low (minor visual issue, minimal user impact)
3 = Medium (noticeable issue, moderate user impact)
4 = High (significant issue, major user impact)
5 = Critical (blocking issue, prevents core functionality)

For each finding, provide:
- severityScore: number 1-5
- severityLabel: one of "Info", "Low", "Medium", "High", "Critical"
- justification: brief explanation of the severity assignment
- recommendation: actionable fix suggestion

Return a JSON array of scored findings matching the input order.`,
            },
            {
              role: 'user',
              content: `Score the following findings for severity:\n${JSON.stringify(input.findings, null, 2)}\n\nReturn JSON array: [{"category": "...", "description": "...", "location": "...", "severityScore": N, "severityLabel": "...", "justification": "...", "recommendation": "..."}]`,
            },
          ],
          temperature: 0.3,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unknown error');
        throw new Error(`Groq API returned ${response.status}: ${errorBody}`);
      }

      const data = await response.json();
      const scoredFindings = this.parseScoringResponse(data, input);

      return { scoredFindings };
    } catch (error: unknown) {
      throw this.createLLMError(error);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parses the Groq scoring response and ensures all findings are scored.
   * Clamps severity scores to [1, 5] range.
   */
  private parseScoringResponse(
    data: unknown,
    input: ScoringInput
  ): ScoringOutput['scoredFindings'] {
    try {
      const content = this.extractContentFromResponse(data);

      // Try to parse JSON from the content
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        return this.getDefaultScoring(input);
      }

      const parsed = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(parsed)) {
        return this.getDefaultScoring(input);
      }

      // Map scored findings, ensuring all input findings are present
      return input.findings.map((finding, index) => {
        const scored = parsed[index] as Record<string, unknown> | undefined;

        const rawScore = scored && scored.severityScore != null
          ? Number(scored.severityScore)
          : 3;
        const validScore = Number.isFinite(rawScore) ? rawScore : 3;
        const clampedScore = Math.min(5, Math.max(1, Math.round(validScore)));

        return {
          category: finding.category,
          description: finding.description,
          location: finding.location,
          severityScore: clampedScore,
          severityLabel: this.getSeverityLabel(clampedScore),
          justification: scored && typeof scored.justification === 'string'
            ? scored.justification
            : 'Severity assigned based on visual impact assessment',
          recommendation: scored && typeof scored.recommendation === 'string'
            ? scored.recommendation
            : 'Review and address the identified issue',
        };
      });
    } catch {
      return this.getDefaultScoring(input);
    }
  }

  /**
   * Extracts text content from a chat completion response format.
   */
  private extractContentFromResponse(data: unknown): string {
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      // OpenAI-compatible chat completion format (used by Groq)
      if (obj.choices && Array.isArray(obj.choices) && obj.choices.length > 0) {
        const choice = obj.choices[0] as Record<string, unknown>;
        if (choice.message && typeof choice.message === 'object') {
          const message = choice.message as Record<string, unknown>;
          if (typeof message.content === 'string') {
            return message.content;
          }
        }
      }
      // Direct content field
      if (typeof obj.content === 'string') {
        return obj.content;
      }
    }
    return '';
  }

  /**
   * Returns default scoring when parsing fails, preserving all input findings.
   */
  private getDefaultScoring(input: ScoringInput): ScoringOutput['scoredFindings'] {
    return input.findings.map((finding) => ({
      category: finding.category,
      description: finding.description,
      location: finding.location,
      severityScore: 3,
      severityLabel: 'Medium',
      justification: 'Default severity assigned due to scoring response parsing failure',
      recommendation: 'Review and address the identified issue',
    }));
  }

  /**
   * Maps a numeric severity score to its label.
   */
  private getSeverityLabel(score: number): string {
    const labels: Record<number, string> = {
      1: 'Info',
      2: 'Low',
      3: 'Medium',
      4: 'High',
      5: 'Critical',
    };
    return labels[score] || 'Medium';
  }

  /**
   * Creates an LLMError from an unknown error, with provider='groq'.
   */
  private createLLMError(error: unknown): LLMError {
    return translateToLLMError(error, 'groq', 'REPORT_API_ERROR');
  }
}
