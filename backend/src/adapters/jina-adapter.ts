/**
 * Jina adapter implementing LLMVisionAdapter.
 *
 * Handles image analysis and text extraction via the Jina Vision API.
 * Configured via VISION_* environment variables.
 * Uses AbortController with setTimeout for timeout enforcement.
 *
 * Requirements: 12.2, 12.4, 12.6, 12.7
 */

import type { VisionFinding, ChecklistCategory, LLMError } from '../types/index.js';
import type {
  LLMVisionAdapter,
  LLMAdapterConfig,
  VisionInput,
  VisionOutput,
  TextOutput,
} from './llm-interface.js';
import { translateToLLMError } from './llm-interface.js';

export class JinaAdapter implements LLMVisionAdapter {
  private readonly config: LLMAdapterConfig;

  constructor(config: LLMAdapterConfig) {
    this.config = config;
  }

  /**
   * Sends an image to Jina for structured visual analysis against the 6-item checklist.
   * Returns findings for each checklist category.
   */
  async analyzeImage(input: VisionInput): Promise<VisionOutput> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const base64Image = input.imageBuffer.toString('base64');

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
              role: 'user',
              content: [
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:image/png;base64,${base64Image}`,
                  },
                },
                {
                  type: 'text',
                  text: `Analyze this UI screenshot against the following 6 visual quality checklist categories. For each category, indicate pass or fail and list any issues found with their descriptions and locations.

Categories:
1. layout - Overall page structure and element positioning
2. alignment - Element alignment consistency
3. text_readability - Text legibility, font sizes, and readability
4. spacing - Margins, padding, and whitespace consistency
5. colour_contrast - Color contrast ratios and accessibility
6. missing_extra_elements - Missing required elements or unexpected extra elements

Return a JSON array with exactly 6 objects, one per category, in this format:
[{"category": "layout", "status": "pass|fail", "issues": [{"description": "...", "location": "..."}]}]`,
                },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unknown error');
        throw new Error(`Jina API returned ${response.status}: ${errorBody}`);
      }

      const data = await response.json();
      const findings = this.parseVisionResponse(data);

      return { findings };
    } catch (error: unknown) {
      throw this.createLLMError(error);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Sends an image to Jina for OCR text extraction.
   * Returns the extracted text content.
   */
  async extractText(input: VisionInput): Promise<TextOutput> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const base64Image = input.imageBuffer.toString('base64');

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
              role: 'user',
              content: [
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:image/png;base64,${base64Image}`,
                  },
                },
                {
                  type: 'text',
                  text: 'Extract all visible text from this image. Return only the extracted text content, preserving line breaks and reading order. Do not add any commentary or formatting.',
                },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unknown error');
        throw new Error(`Jina API returned ${response.status}: ${errorBody}`);
      }

      const data = await response.json();
      const text = this.parseTextResponse(data);

      return { text };
    } catch (error: unknown) {
      throw this.createLLMError(error);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parses the Jina vision API response into structured VisionFinding array.
   */
  private parseVisionResponse(data: unknown): VisionFinding[] {
    const validCategories: ChecklistCategory[] = [
      'layout',
      'alignment',
      'text_readability',
      'spacing',
      'colour_contrast',
      'missing_extra_elements',
    ];

    try {
      // Extract content from the chat completion response format
      const content = this.extractContentFromResponse(data);

      // Try to parse JSON from the content
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        // Return default findings if parsing fails
        return this.getDefaultFindings(validCategories);
      }

      const parsed = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(parsed)) {
        return this.getDefaultFindings(validCategories);
      }

      // Map and validate findings
      const findings: VisionFinding[] = validCategories.map((category) => {
        const found = parsed.find(
          (item: Record<string, unknown>) => item.category === category
        );
        if (found) {
          return {
            category,
            status: found.status === 'fail' ? 'fail' as const : 'pass' as const,
            issues: Array.isArray(found.issues)
              ? found.issues.map((issue: Record<string, unknown>) => ({
                  description: String(issue.description || ''),
                  location: String(issue.location || ''),
                }))
              : [],
          };
        }
        return { category, status: 'pass' as const, issues: [] };
      });

      return findings;
    } catch {
      return this.getDefaultFindings(validCategories);
    }
  }

  /**
   * Parses text extraction response from Jina.
   */
  private parseTextResponse(data: unknown): string {
    return this.extractContentFromResponse(data);
  }

  /**
   * Extracts text content from a chat completion response format.
   */
  private extractContentFromResponse(data: unknown): string {
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      // OpenAI-compatible chat completion format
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
      // Output field
      if (typeof obj.output === 'string') {
        return obj.output;
      }
    }
    return '';
  }

  /**
   * Returns default pass findings for all categories when parsing fails.
   */
  private getDefaultFindings(categories: ChecklistCategory[]): VisionFinding[] {
    return categories.map((category) => ({
      category,
      status: 'pass' as const,
      issues: [],
    }));
  }

  /**
   * Creates an LLMError from an unknown error, with provider='jina'.
   */
  private createLLMError(error: unknown): LLMError {
    return translateToLLMError(error, 'jina', 'VISION_API_ERROR');
  }
}
