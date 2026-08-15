/**
 * Unit tests for VisionService.
 *
 * Tests the service layer that wraps the LLMVisionAdapter with error handling.
 */

import { describe, it, expect, vi } from 'vitest';
import { VisionService } from './vision-service.js';
import type { LLMVisionAdapter, VisionInput, VisionOutput, TextOutput } from '../adapters/llm-interface.js';
import type { VisionFinding, LLMError } from '../types/index.js';

function createMockAdapter(overrides: Partial<LLMVisionAdapter> = {}): LLMVisionAdapter {
  return {
    analyzeImage: vi.fn().mockResolvedValue({ findings: [] }),
    extractText: vi.fn().mockResolvedValue({ text: '' }),
    ...overrides,
  };
}

describe('VisionService', () => {
  describe('analyzeImage', () => {
    it('should return findings from the adapter', async () => {
      const mockFindings: VisionFinding[] = [
        { category: 'layout', status: 'pass', issues: [] },
        { category: 'alignment', status: 'fail', issues: [{ description: 'Misaligned button', location: 'header' }] },
        { category: 'text_readability', status: 'pass', issues: [] },
        { category: 'spacing', status: 'pass', issues: [] },
        { category: 'colour_contrast', status: 'fail', issues: [{ description: 'Low contrast text', location: 'footer' }] },
        { category: 'missing_extra_elements', status: 'pass', issues: [] },
      ];

      const adapter = createMockAdapter({
        analyzeImage: vi.fn().mockResolvedValue({ findings: mockFindings }),
      });

      const service = new VisionService(adapter);
      const result = await service.analyzeImage(Buffer.from('fake-image'), '/path/to/image.png');

      expect(result).toEqual(mockFindings);
      expect(adapter.analyzeImage).toHaveBeenCalledWith({
        imageBuffer: Buffer.from('fake-image'),
        imagePath: '/path/to/image.png',
      });
    });

    it('should throw LLMError with VISION_API_TIMEOUT code on AbortError', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';

      const adapter = createMockAdapter({
        analyzeImage: vi.fn().mockRejectedValue(abortError),
      });

      const service = new VisionService(adapter);

      try {
        await service.analyzeImage(Buffer.from('fake-image'), '/path/to/image.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const llmError = error as LLMError;
        expect(llmError.code).toBe('VISION_API_TIMEOUT');
        expect(llmError.provider).toBe('jina');
        expect(llmError.message).toContain('timed out');
      }
    });

    it('should throw LLMError with VISION_API_ERROR code on other errors', async () => {
      const adapter = createMockAdapter({
        analyzeImage: vi.fn().mockRejectedValue(new Error('Jina API returned 500: Internal Server Error')),
      });

      const service = new VisionService(adapter);

      try {
        await service.analyzeImage(Buffer.from('fake-image'), '/path/to/image.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const llmError = error as LLMError;
        expect(llmError.code).toBe('VISION_API_ERROR');
        expect(llmError.provider).toBe('jina');
        expect(llmError.message).toContain('Jina API returned 500');
      }
    });
  });

  describe('extractText', () => {
    it('should return text from the adapter', async () => {
      const adapter = createMockAdapter({
        extractText: vi.fn().mockResolvedValue({ text: 'Hello World\nThis is extracted text.' }),
      });

      const service = new VisionService(adapter);
      const result = await service.extractText(Buffer.from('fake-image'), '/path/to/image.png');

      expect(result).toBe('Hello World\nThis is extracted text.');
      expect(adapter.extractText).toHaveBeenCalledWith({
        imageBuffer: Buffer.from('fake-image'),
        imagePath: '/path/to/image.png',
      });
    });

    it('should throw LLMError with VISION_API_TIMEOUT code on AbortError', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';

      const adapter = createMockAdapter({
        extractText: vi.fn().mockRejectedValue(abortError),
      });

      const service = new VisionService(adapter);

      try {
        await service.extractText(Buffer.from('fake-image'), '/path/to/image.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const llmError = error as LLMError;
        expect(llmError.code).toBe('VISION_API_TIMEOUT');
        expect(llmError.provider).toBe('jina');
        expect(llmError.message).toContain('timed out');
      }
    });

    it('should throw LLMError with VISION_API_ERROR code on other errors', async () => {
      const adapter = createMockAdapter({
        extractText: vi.fn().mockRejectedValue(new Error('Network failure')),
      });

      const service = new VisionService(adapter);

      try {
        await service.extractText(Buffer.from('fake-image'), '/path/to/image.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const llmError = error as LLMError;
        expect(llmError.code).toBe('VISION_API_ERROR');
        expect(llmError.provider).toBe('jina');
        expect(llmError.message).toContain('Network failure');
      }
    });

    it('should return empty string when adapter returns empty text', async () => {
      const adapter = createMockAdapter({
        extractText: vi.fn().mockResolvedValue({ text: '' }),
      });

      const service = new VisionService(adapter);
      const result = await service.extractText(Buffer.from('fake-image'), '/path/to/image.png');

      expect(result).toBe('');
    });
  });
});
