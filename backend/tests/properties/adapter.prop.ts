/**
 * Property 20: LLM error translation
 * Feature: visual-qa-automation, Property 20: LLM error translation
 *
 * Validates: Requirements 12.6
 *
 * Properties tested:
 * 1. For any error and provider, the result always has code, message, and provider fields
 * 2. The provider field always matches the input provider name
 * 3. AbortError inputs always produce timeout codes: VISION_API_TIMEOUT for jina, REPORT_API_TIMEOUT for groq
 * 4. Non-AbortError Error inputs use the defaultCode parameter as the code
 * 5. Non-Error inputs are converted to string in the message field
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { translateToLLMError } from '../../src/adapters/llm-interface.js';

// Arbitrary for provider names (jina or groq)
const providerArb = fc.constantFrom('jina', 'groq');

// Arbitrary for default error codes
const defaultCodeArb = fc.constantFrom(
  'VISION_API_ERROR',
  'REPORT_API_ERROR',
  'VISION_API_TIMEOUT',
  'REPORT_API_TIMEOUT',
  'UNKNOWN_ERROR'
);

// Arbitrary for AbortError
const abortErrorArb = fc.constant(null).map(() => {
  const err = new Error('The operation was aborted');
  err.name = 'AbortError';
  return err;
});

// Arbitrary for non-AbortError Error objects
const regularErrorArb = fc.string({ minLength: 1, maxLength: 200 }).map((msg) => {
  const err = new Error(msg);
  // Ensure it's not an AbortError
  err.name = 'Error';
  return err;
});

// Arbitrary for non-Error values (strings, numbers, objects, etc.)
const nonErrorArb = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.double({ noNaN: true }),
  fc.boolean(),
  fc.constant(null),
  fc.constant(undefined),
  fc.record({ code: fc.string(), message: fc.string() })
);

describe('Feature: visual-qa-automation, Property 20: LLM error translation', () => {
  describe('Property 20.1: Result always has code, message, and provider fields', () => {
    it('for any error type and provider, translateToLLMError returns an object with code, message, and provider', () => {
      /**
       * Validates: Requirements 12.6
       */
      const anyErrorArb = fc.oneof(
        abortErrorArb,
        regularErrorArb,
        nonErrorArb
      );

      fc.assert(
        fc.property(
          anyErrorArb,
          providerArb,
          defaultCodeArb,
          (error, provider, defaultCode) => {
            const result = translateToLLMError(error, provider, defaultCode);

            // All three fields must exist and be strings
            expect(result).toHaveProperty('code');
            expect(result).toHaveProperty('message');
            expect(result).toHaveProperty('provider');
            expect(typeof result.code).toBe('string');
            expect(typeof result.message).toBe('string');
            expect(typeof result.provider).toBe('string');
            // Fields must be non-empty
            expect(result.code.length).toBeGreaterThan(0);
            expect(result.message.length).toBeGreaterThan(0);
            expect(result.provider.length).toBeGreaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 20.2: Provider field always matches the input provider name', () => {
    it('for any error and provider, the result provider field equals the input provider', () => {
      /**
       * Validates: Requirements 12.6
       */
      const anyErrorArb = fc.oneof(
        abortErrorArb,
        regularErrorArb,
        nonErrorArb
      );

      fc.assert(
        fc.property(
          anyErrorArb,
          providerArb,
          defaultCodeArb,
          (error, provider, defaultCode) => {
            const result = translateToLLMError(error, provider, defaultCode);
            expect(result.provider).toBe(provider);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 20.3: AbortError inputs produce correct timeout codes', () => {
    it('AbortError with jina produces VISION_API_TIMEOUT, with groq produces REPORT_API_TIMEOUT', () => {
      /**
       * Validates: Requirements 12.6
       */
      fc.assert(
        fc.property(
          abortErrorArb,
          providerArb,
          defaultCodeArb,
          (error, provider, defaultCode) => {
            const result = translateToLLMError(error, provider, defaultCode);

            if (provider === 'jina') {
              expect(result.code).toBe('VISION_API_TIMEOUT');
            } else {
              expect(result.code).toBe('REPORT_API_TIMEOUT');
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 20.4: Non-AbortError Error inputs use defaultCode as the code', () => {
    it('for any regular Error, the result code equals the defaultCode parameter', () => {
      /**
       * Validates: Requirements 12.6
       */
      fc.assert(
        fc.property(
          regularErrorArb,
          providerArb,
          defaultCodeArb,
          (error, provider, defaultCode) => {
            const result = translateToLLMError(error, provider, defaultCode);
            expect(result.code).toBe(defaultCode);
            expect(result.message).toBe(error.message);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 20.5: Non-Error inputs are converted to string in message', () => {
    it('for any non-Error value, the result message equals String(value)', () => {
      /**
       * Validates: Requirements 12.6
       */
      fc.assert(
        fc.property(
          nonErrorArb,
          providerArb,
          defaultCodeArb,
          (error, provider, defaultCode) => {
            const result = translateToLLMError(error, provider, defaultCode);
            expect(result.code).toBe(defaultCode);
            expect(result.message).toBe(String(error));
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
