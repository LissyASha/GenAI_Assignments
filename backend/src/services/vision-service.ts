/**
 * Vision Service — orchestrates image analysis and text extraction via the LLM vision adapter.
 *
 * Wraps the LLMVisionAdapter with error handling and a clean interface for
 * the rest of the application. Uses dependency injection for testability.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import type { VisionFinding, LLMError } from '../types/index.js';
import type { LLMVisionAdapter } from '../adapters/llm-interface.js';
import { translateToLLMError } from '../adapters/llm-interface.js';
import { JinaAdapter } from '../adapters/jina-adapter.js';
import { config } from '../config/index.js';

export class VisionService {
  private readonly adapter: LLMVisionAdapter;

  constructor(adapter: LLMVisionAdapter) {
    this.adapter = adapter;
  }

  /**
   * Analyzes an image against the 6-item visual quality checklist.
   * Returns structured findings for each category.
   *
   * @throws LLMError with code VISION_API_TIMEOUT (504) on timeout
   * @throws LLMError with code VISION_API_ERROR (502) on other errors
   */
  async analyzeImage(imageBuffer: Buffer, imagePath: string): Promise<VisionFinding[]> {
    try {
      const result = await this.adapter.analyzeImage({ imageBuffer, imagePath });
      return result.findings;
    } catch (error: unknown) {
      throw translateToLLMError(error, 'jina', 'VISION_API_ERROR');
    }
  }

  /**
   * Extracts text content from an image using OCR via the vision adapter.
   * Returns the extracted text string.
   *
   * @throws LLMError with code VISION_API_TIMEOUT (504) on timeout
   * @throws LLMError with code VISION_API_ERROR (502) on other errors
   */
  async extractText(imageBuffer: Buffer, imagePath: string): Promise<string> {
    try {
      const result = await this.adapter.extractText({ imageBuffer, imagePath });
      return result.text;
    } catch (error: unknown) {
      throw translateToLLMError(error, 'jina', 'VISION_API_ERROR');
    }
  }
}

/**
 * Factory function that creates a VisionService instance configured with the Jina adapter.
 * Uses the application config for adapter settings.
 */
export function createVisionService(): VisionService {
  const adapter = new JinaAdapter({
    apiUrl: config.vision.apiUrl,
    apiKey: config.vision.apiKey,
    modelName: config.vision.modelName,
    timeoutMs: config.vision.timeoutMs,
  });
  return new VisionService(adapter);
}
