/**
 * Unit tests for LLM adapters (Jina and Groq).
 * Tests error translation, timeout handling, and adapter contracts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { JinaAdapter } from './jina-adapter.js';
import { GroqAdapter } from './groq-adapter.js';
import { translateToLLMError } from './llm-interface.js';
import type { LLMAdapterConfig } from './llm-interface.js';

// ─── Error Translation Tests ─────────────────────────────────────────────────

describe('translateToLLMError', () => {
  it('should translate AbortError to timeout code for jina', () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';

    const result = translateToLLMError(abortError, 'jina', 'VISION_API_ERROR');

    expect(result).toEqual({
      code: 'VISION_API_TIMEOUT',
      message: 'Request to jina timed out',
      provider: 'jina',
    });
  });

  it('should translate AbortError to timeout code for groq', () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';

    const result = translateToLLMError(abortError, 'groq', 'REPORT_API_ERROR');

    expect(result).toEqual({
      code: 'REPORT_API_TIMEOUT',
      message: 'Request to groq timed out',
      provider: 'groq',
    });
  });

  it('should translate generic Error with default code', () => {
    const error = new Error('Connection refused');

    const result = translateToLLMError(error, 'jina', 'VISION_API_ERROR');

    expect(result).toEqual({
      code: 'VISION_API_ERROR',
      message: 'Connection refused',
      provider: 'jina',
    });
  });

  it('should translate non-Error values to string', () => {
    const result = translateToLLMError('string error', 'groq', 'REPORT_API_ERROR');

    expect(result).toEqual({
      code: 'REPORT_API_ERROR',
      message: 'string error',
      provider: 'groq',
    });
  });

  it('should always include provider name in the error', () => {
    const error = new Error('test');
    const resultJina = translateToLLMError(error, 'jina', 'VISION_API_ERROR');
    const resultGroq = translateToLLMError(error, 'groq', 'REPORT_API_ERROR');

    expect(resultJina.provider).toBe('jina');
    expect(resultGroq.provider).toBe('groq');
  });
});

// ─── Jina Adapter Tests ──────────────────────────────────────────────────────

describe('JinaAdapter', () => {
  const config: LLMAdapterConfig = {
    apiUrl: 'https://api.jina.test/v1/chat/completions',
    apiKey: 'test-jina-key',
    modelName: 'jina-vision-model',
    timeoutMs: 5000,
  };

  let adapter: JinaAdapter;

  beforeEach(() => {
    adapter = new JinaAdapter(config);
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('analyzeImage', () => {
    it('should return findings on successful API response', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: JSON.stringify([
                { category: 'layout', status: 'pass', issues: [] },
                { category: 'alignment', status: 'fail', issues: [{ description: 'Misaligned button', location: 'Header' }] },
                { category: 'text_readability', status: 'pass', issues: [] },
                { category: 'spacing', status: 'pass', issues: [] },
                { category: 'colour_contrast', status: 'fail', issues: [{ description: 'Low contrast text', location: 'Footer' }] },
                { category: 'missing_extra_elements', status: 'pass', issues: [] },
              ]),
            },
          },
        ],
      };

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      } as Response);

      const result = await adapter.analyzeImage({
        imageBuffer: Buffer.from('fake-image'),
        imagePath: '/path/to/image.png',
      });

      expect(result.findings).toHaveLength(6);
      expect(result.findings[0].category).toBe('layout');
      expect(result.findings[0].status).toBe('pass');
      expect(result.findings[1].category).toBe('alignment');
      expect(result.findings[1].status).toBe('fail');
      expect(result.findings[1].issues).toHaveLength(1);
      expect(result.findings[1].issues[0].description).toBe('Misaligned button');
    });

    it('should throw LLMError with VISION_API_ERROR on non-ok response', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('Internal Server Error'),
      } as unknown as Response);

      try {
        await adapter.analyzeImage({
          imageBuffer: Buffer.from('fake-image'),
          imagePath: '/path/to/image.png',
        });
        expect.fail('Should have thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('VISION_API_ERROR');
        expect(llmError.provider).toBe('jina');
        expect(llmError.message).toContain('500');
      }
    });

    it('should throw LLMError with VISION_API_TIMEOUT on timeout', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      vi.mocked(fetch).mockRejectedValue(abortError);

      try {
        await adapter.analyzeImage({
          imageBuffer: Buffer.from('fake-image'),
          imagePath: '/path/to/image.png',
        });
        expect.fail('Should have thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('VISION_API_TIMEOUT');
        expect(llmError.provider).toBe('jina');
      }
    });

    it('should return 6 default findings when response is unparseable', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ choices: [{ message: { content: 'not json' } }] }),
      } as Response);

      const result = await adapter.analyzeImage({
        imageBuffer: Buffer.from('fake-image'),
        imagePath: '/path/to/image.png',
      });

      expect(result.findings).toHaveLength(6);
      result.findings.forEach((finding) => {
        expect(finding.status).toBe('pass');
        expect(finding.issues).toEqual([]);
      });
    });
  });

  describe('extractText', () => {
    it('should return extracted text on successful API response', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          choices: [{ message: { content: 'Hello World\nLine 2' } }],
        }),
      } as Response);

      const result = await adapter.extractText({
        imageBuffer: Buffer.from('fake-image'),
        imagePath: '/path/to/image.png',
      });

      expect(result.text).toBe('Hello World\nLine 2');
    });

    it('should throw LLMError with VISION_API_TIMEOUT on timeout', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      vi.mocked(fetch).mockRejectedValue(abortError);

      try {
        await adapter.extractText({
          imageBuffer: Buffer.from('fake-image'),
          imagePath: '/path/to/image.png',
        });
        expect.fail('Should have thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('VISION_API_TIMEOUT');
        expect(llmError.provider).toBe('jina');
      }
    });
  });
});

// ─── Groq Adapter Tests ──────────────────────────────────────────────────────

describe('GroqAdapter', () => {
  const config: LLMAdapterConfig = {
    apiUrl: 'https://api.groq.test/v1/chat/completions',
    apiKey: 'test-groq-key',
    modelName: 'groq-text-model',
    timeoutMs: 5000,
  };

  let adapter: GroqAdapter;

  beforeEach(() => {
    adapter = new GroqAdapter(config);
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('generateScoring', () => {
    it('should return scored findings on successful API response', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: JSON.stringify([
                {
                  category: 'layout',
                  description: 'Overlapping elements',
                  location: 'Main content',
                  severityScore: 4,
                  severityLabel: 'High',
                  justification: 'Elements overlap causing user confusion',
                  recommendation: 'Add proper flex layout',
                },
              ]),
            },
          },
        ],
      };

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      } as Response);

      const result = await adapter.generateScoring({
        findings: [
          { category: 'layout', description: 'Overlapping elements', location: 'Main content' },
        ],
      });

      expect(result.scoredFindings).toHaveLength(1);
      expect(result.scoredFindings[0].severityScore).toBe(4);
      expect(result.scoredFindings[0].severityLabel).toBe('High');
      expect(result.scoredFindings[0].justification).toBe('Elements overlap causing user confusion');
      expect(result.scoredFindings[0].recommendation).toBe('Add proper flex layout');
    });

    it('should clamp severity scores to [1, 5] range', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: JSON.stringify([
                { severityScore: 0, severityLabel: 'None', justification: 'test', recommendation: 'test' },
                { severityScore: 10, severityLabel: 'Extreme', justification: 'test', recommendation: 'test' },
                { severityScore: 3, severityLabel: 'Medium', justification: 'test', recommendation: 'test' },
              ]),
            },
          },
        ],
      };

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      } as Response);

      const result = await adapter.generateScoring({
        findings: [
          { category: 'a', description: 'desc1', location: 'loc1' },
          { category: 'b', description: 'desc2', location: 'loc2' },
          { category: 'c', description: 'desc3', location: 'loc3' },
        ],
      });

      expect(result.scoredFindings[0].severityScore).toBe(1);  // clamped from 0
      expect(result.scoredFindings[1].severityScore).toBe(5);  // clamped from 10
      expect(result.scoredFindings[2].severityScore).toBe(3);  // unchanged
    });

    it('should preserve all input findings count in output', async () => {
      const mockResponse = {
        choices: [{ message: { content: '[]' } }],
      };

      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      } as Response);

      const findings = Array.from({ length: 5 }, (_, i) => ({
        category: `cat${i}`,
        description: `desc${i}`,
        location: `loc${i}`,
      }));

      const result = await adapter.generateScoring({ findings });

      expect(result.scoredFindings).toHaveLength(5);
    });

    it('should throw LLMError with REPORT_API_ERROR on non-ok response', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 429,
        text: () => Promise.resolve('Rate limited'),
      } as unknown as Response);

      try {
        await adapter.generateScoring({
          findings: [{ category: 'test', description: 'test', location: 'test' }],
        });
        expect.fail('Should have thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_ERROR');
        expect(llmError.provider).toBe('groq');
        expect(llmError.message).toContain('429');
      }
    });

    it('should throw LLMError with REPORT_API_TIMEOUT on timeout', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      vi.mocked(fetch).mockRejectedValue(abortError);

      try {
        await adapter.generateScoring({
          findings: [{ category: 'test', description: 'test', location: 'test' }],
        });
        expect.fail('Should have thrown');
      } catch (error: unknown) {
        const llmError = error as { code: string; message: string; provider: string };
        expect(llmError.code).toBe('REPORT_API_TIMEOUT');
        expect(llmError.provider).toBe('groq');
      }
    });

    it('should return default scoring when response content is unparseable', async () => {
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ choices: [{ message: { content: 'not json at all' } }] }),
      } as Response);

      const result = await adapter.generateScoring({
        findings: [{ category: 'test', description: 'test desc', location: 'test loc' }],
      });

      expect(result.scoredFindings).toHaveLength(1);
      expect(result.scoredFindings[0].severityScore).toBe(3);
      expect(result.scoredFindings[0].severityLabel).toBe('Medium');
      expect(result.scoredFindings[0].justification).toBeTruthy();
    });
  });
});
