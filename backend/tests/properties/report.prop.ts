/**
 * Property 14: Report filename pattern
 * Feature: visual-qa-automation, Property 14: Report filename pattern
 *
 * Validates: Requirements 8.9
 *
 * Properties tested:
 * For any valid mode and any timestamp, the stored report filename matches
 * the regex: ^vqa-report-(current-sprint|pixel|text-diff|hybrid)-\d{8}T\d{6}\.html$
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { mkdir, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Valid analysis modes
const VALID_MODES = ['current-sprint', 'pixel', 'text-diff', 'hybrid'] as const;
type AnalysisMode = (typeof VALID_MODES)[number];

// The expected filename pattern
const FILENAME_PATTERN = /^vqa-report-(current-sprint|pixel|text-diff|hybrid)-\d{8}T\d{6}\.html$/;

describe('Feature: visual-qa-automation, Property 14: Report filename pattern', () => {
  let tempDir: string;

  beforeEach(async () => {
    // Create a unique temp directory for each test run
    tempDir = join(tmpdir(), `vqa-report-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(tempDir, { recursive: true });
  });

  afterEach(async () => {
    // Clean up the temp directory
    try {
      await rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  it('for any mode and any timestamp, storeReport filename matches vqa-report-{mode}-{timestamp}.html pattern', async () => {
    /**
     * Validates: Requirements 8.9
     */

    // Mock the config module to use our temp directory
    vi.doMock('../../src/config/index.js', () => ({
      config: {
        history: {
          storagePath: tempDir,
        },
      },
    }));

    // Import storeReport after mocking
    const { storeReport } = await import('../../src/services/report-store.js');

    await fc.assert(
      fc.asyncProperty(
        // Generate a random valid mode
        fc.constantFrom(...VALID_MODES),
        // Generate a random findings count (non-negative integer)
        fc.nat({ max: 1000 }),
        // Generate a random severity distribution
        fc.dictionary(
          fc.constantFrom('1', '2', '3', '4', '5'),
          fc.nat({ max: 100 })
        ),
        // Generate random HTML content
        fc.string({ minLength: 1, maxLength: 500 }),
        async (mode, findingsCount, severityDist, htmlContent) => {
          // Convert string keys to number keys for the severity distribution
          const severityDistribution: Record<number, number> = {};
          for (const [key, value] of Object.entries(severityDist)) {
            severityDistribution[Number(key)] = value;
          }

          const htmlBuffer = Buffer.from(`<html><body>${htmlContent}</body></html>`);

          const metadata = await storeReport(
            htmlBuffer,
            mode as AnalysisMode,
            findingsCount,
            severityDistribution
          );

          // The filename must match the expected pattern
          expect(metadata.filename).toMatch(FILENAME_PATTERN);

          // The filename must contain the correct mode
          expect(metadata.filename).toContain(`vqa-report-${mode}-`);

          // The filename must end with .html
          expect(metadata.filename).toMatch(/\.html$/);
        }
      ),
      { numRuns: 100 }
    );

    vi.doUnmock('../../src/config/index.js');
  });
});
