/**
 * Property 7: Pixel threshold and rounding
 * Feature: visual-qa-automation, Property 7: Pixel threshold and rounding
 *
 * Validates: Requirements 4.2, 4.3
 *
 * Properties tested:
 * 1. withinThreshold correctness: result.withinThreshold === (result.mismatchPercentage <= threshold)
 * 2. 2-decimal rounding: mismatchPercentage has at most 2 decimal places
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { compare } from '../../src/services/pixel-comparator.js';

/**
 * Creates a solid-color PNG buffer with given dimensions and RGBA fill.
 */
function createPngBuffer(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a: number
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = a;
    }
  }
  return PNG.sync.write(png);
}

/**
 * Creates a PNG buffer with random pixel data based on a pattern seed.
 * Each pixel's color is determined by its position and the provided color arrays.
 */
function createPatternedPngBuffer(
  width: number,
  height: number,
  pixels: { r: number; g: number; b: number; a: number }[][]
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const pixel = pixels[y][x];
      png.data[idx] = pixel.r;
      png.data[idx + 1] = pixel.g;
      png.data[idx + 2] = pixel.b;
      png.data[idx + 3] = pixel.a;
    }
  }
  return PNG.sync.write(png);
}

// Track temp directories created during tests for cleanup
const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-prop-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  // Clean up all temp directories
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
  tempDirs.length = 0;
});

/**
 * Arbitrary for a single RGBA pixel value (0-255 per channel).
 */
const arbPixel = fc.record({
  r: fc.integer({ min: 0, max: 255 }),
  g: fc.integer({ min: 0, max: 255 }),
  b: fc.integer({ min: 0, max: 255 }),
  a: fc.integer({ min: 0, max: 255 }),
});

/**
 * Arbitrary that generates a pair of images (as pixel grids) with given dimensions.
 */
function arbImagePair(width: number, height: number) {
  const arbRow = fc.array(arbPixel, { minLength: width, maxLength: width });
  const arbGrid = fc.array(arbRow, { minLength: height, maxLength: height });
  return fc.tuple(arbGrid, arbGrid);
}

describe('Feature: visual-qa-automation, Property 7: Pixel threshold and rounding', () => {
  describe('Property 7.1: withinThreshold correctness', () => {
    it('for any comparison result, withinThreshold equals (mismatchPercentage <= threshold)', async () => {
      /**
       * Validates: Requirements 4.2
       */
      await fc.assert(
        fc.asyncProperty(
          // Generate small image dimensions for speed (2-10 pixels per side)
          fc.integer({ min: 2, max: 10 }),
          fc.integer({ min: 2, max: 10 }),
          // Generate a threshold between 0 and 100
          fc.double({ min: 0, max: 100, noNaN: true }),
          // Generate two solid colors for baseline and current (simple, fast approach)
          arbPixel,
          arbPixel,
          async (width, height, threshold, baselineColor, currentColor) => {
            const tempDir = createTempDir();
            const baselinePath = path.join(tempDir, 'baseline.png');
            const currentPath = path.join(tempDir, 'current.png');

            // Create test images
            const baselineBuf = createPngBuffer(
              width, height,
              baselineColor.r, baselineColor.g, baselineColor.b, baselineColor.a
            );
            const currentBuf = createPngBuffer(
              width, height,
              currentColor.r, currentColor.g, currentColor.b, currentColor.a
            );

            fs.writeFileSync(baselinePath, baselineBuf);
            fs.writeFileSync(currentPath, currentBuf);

            const result = await compare(baselinePath, currentPath, {
              diffThreshold: threshold,
              storagePath: path.join(tempDir, 'diffs'),
            });

            // withinThreshold must be exactly (mismatchPercentage <= threshold)
            const expected = result.mismatchPercentage <= threshold;
            expect(result.withinThreshold).toBe(expected);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 7.2: 2-decimal rounding', () => {
    it('for any comparison result, mismatchPercentage has at most 2 decimal places', async () => {
      /**
       * Validates: Requirements 4.3
       */
      await fc.assert(
        fc.asyncProperty(
          // Generate small image dimensions for speed (2-10 pixels per side)
          fc.integer({ min: 2, max: 10 }),
          fc.integer({ min: 2, max: 10 }),
          // Generate a threshold (not relevant for this property, but needed for the call)
          fc.double({ min: 0, max: 100, noNaN: true }),
          // Generate two solid colors
          arbPixel,
          arbPixel,
          async (width, height, threshold, baselineColor, currentColor) => {
            const tempDir = createTempDir();
            const baselinePath = path.join(tempDir, 'baseline.png');
            const currentPath = path.join(tempDir, 'current.png');

            // Create test images
            const baselineBuf = createPngBuffer(
              width, height,
              baselineColor.r, baselineColor.g, baselineColor.b, baselineColor.a
            );
            const currentBuf = createPngBuffer(
              width, height,
              currentColor.r, currentColor.g, currentColor.b, currentColor.a
            );

            fs.writeFileSync(baselinePath, baselineBuf);
            fs.writeFileSync(currentPath, currentBuf);

            const result = await compare(baselinePath, currentPath, {
              diffThreshold: threshold,
              storagePath: path.join(tempDir, 'diffs'),
            });

            // Verify mismatchPercentage has at most 2 decimal places.
            // Multiplying by 100 should yield an integer (within floating point tolerance).
            const scaled = result.mismatchPercentage * 100;
            expect(Math.abs(scaled - Math.round(scaled))).toBeLessThan(1e-9);

            // Also verify mismatchPercentage is in valid range [0, 100]
            expect(result.mismatchPercentage).toBeGreaterThanOrEqual(0);
            expect(result.mismatchPercentage).toBeLessThanOrEqual(100);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
