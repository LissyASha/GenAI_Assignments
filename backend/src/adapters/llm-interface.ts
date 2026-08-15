/**
 * Abstract LLM interface and adapter contracts.
 *
 * Defines provider-agnostic contracts for vision analysis and text generation.
 * Adapters implement these interfaces to isolate business logic from provider specifics.
 *
 * Requirements: 12.1, 12.5
 */

import type { VisionFinding, LLMError } from '../types/index.js';

// ─── Vision Adapter Types ────────────────────────────────────────────────────

export interface VisionInput {
  imageBuffer: Buffer;
  imagePath: string;
}

export interface VisionOutput {
  findings: VisionFinding[];
}

export interface TextOutput {
  text: string;
}

// ─── Text/Scoring Adapter Types ──────────────────────────────────────────────

export interface ScoringInput {
  findings: Array<{
    category: string;
    description: string;
    location: string;
  }>;
}

export interface ScoringOutput {
  scoredFindings: Array<{
    category: string;
    description: string;
    location: string;
    severityScore: number;
    severityLabel: string;
    justification: string;
    recommendation: string;
  }>;
}

// ─── Adapter Interfaces ──────────────────────────────────────────────────────

/**
 * Vision adapter contract for image analysis and text extraction.
 * Implemented by providers that support vision/multimodal capabilities (e.g., Jina).
 */
export interface LLMVisionAdapter {
  analyzeImage(input: VisionInput): Promise<VisionOutput>;
  extractText(input: VisionInput): Promise<TextOutput>;
}

/**
 * Text adapter contract for severity scoring and recommendation generation.
 * Implemented by providers that support text generation (e.g., Groq).
 */
export interface LLMTextAdapter {
  generateScoring(input: ScoringInput): Promise<ScoringOutput>;
}

// ─── Adapter Configuration ───────────────────────────────────────────────────

export interface LLMAdapterConfig {
  apiUrl: string;
  apiKey: string;
  modelName: string;
  timeoutMs: number;
}

// ─── Error Helpers ───────────────────────────────────────────────────────────

/**
 * Translates a provider-specific error into the common LLMError format.
 */
export function translateToLLMError(
  error: unknown,
  provider: string,
  defaultCode: string
): LLMError {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      const timeoutCode = provider === 'jina' ? 'VISION_API_TIMEOUT' : 'REPORT_API_TIMEOUT';
      return {
        code: timeoutCode,
        message: `Request to ${provider} timed out`,
        provider,
      };
    }
    return {
      code: defaultCode,
      message: error.message,
      provider,
    };
  }
  return {
    code: defaultCode,
    message: String(error),
    provider,
  };
}
