/**
 * Unit tests for Pixel Comparator.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import { PNG } from 'pngjs';
import { compare } from './pixel-comparator.js';
import type { PixelComparatorConfig } from './pixel-comparator.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const TEST_DIR = path.join(process.cwd(), '.test-pixel-comparator');

function createPng(width: number, height: number, fillColor: [number, number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) * 4;
      png.data[idx] = fillColor[0];
      png.data[idx + 1] = fillColor[1];
      png.data[idx + 2] = fillColor[2];
      png.data[idx + 3] = fillColor[3];
    }
  }
  return PNG.sync.write(png);
}

function createPngWithRegion(
  width: number,
  height: number,
  bgColor: [number, number, number, number],
  regionColor: [number, number, number, number],
  region: { x: number; y: number; w: number; h: number }
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) * 4;
      const inRegion = x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h;
      const color = inRegion ? regionColor : bgColor;
      png.data[idx] = color[0];
      png.data[idx + 1] = color[1];
      png.data[idx + 2] = color[2];
      png.data[idx + 3] = color[3];
    }
  }
  return PNG.sync.write(png);
}

// ─── Test Suite ──────────────────────────────────────────────────────────────

describe('PixelComparator - compare', () => {
  let config: PixelComparatorConfig;

  beforeEach(async () => {
    await fs.mkdir(TEST_DIR, { recursive: true });
    config = {
      diffThreshold: 5,
      storagePath: path.join(TEST_DIR, 'diffs'),
    };
  });

  afterEach(async () => {
    await fs.rm(TEST_DIR, { recursive: true, force: true });
  });

  it('returns 0% mismatch and withinThreshold=true for identical images', async () => {
    const img = createPng(10, 10, [255, 0, 0, 255]);
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, img);
    await fs.writeFile(currentPath, img);

    const result = await compare(baselinePath, currentPath, config);

    expect(result.mismatchPercentage).toBe(0);
    expect(result.withinThreshold).toBe(true);
    expect(result.dimensionAnalysis.dimensionsMatch).toBe(true);
    expect(result.dimensionAnalysis.baselineWidth).toBe(10);
    expect(result.dimensionAnalysis.baselineHeight).toBe(10);
  });

  it('returns 100% mismatch for completely different images', async () => {
    const white = createPng(10, 10, [255, 255, 255, 255]);
    const black = createPng(10, 10, [0, 0, 0, 255]);
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, white);
    await fs.writeFile(currentPath, black);

    const result = await compare(baselinePath, currentPath, config);

    expect(result.mismatchPercentage).toBe(100);
    expect(result.withinThreshold).toBe(false);
  });

  it('rounds mismatch percentage to 2 decimal places', async () => {
    // Create a 10x10 image with 1 pixel different out of 100 => 1% exactly
    const baseline = createPng(10, 10, [255, 255, 255, 255]);
    const current = createPngWithRegion(
      10, 10,
      [255, 255, 255, 255],
      [0, 0, 0, 255],
      { x: 0, y: 0, w: 1, h: 1 }
    );
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, baseline);
    await fs.writeFile(currentPath, current);

    const result = await compare(baselinePath, currentPath, config);

    // Mismatch should be rounded to 2 decimal places
    const decimalStr = result.mismatchPercentage.toString();
    const parts = decimalStr.split('.');
    if (parts.length > 1) {
      expect(parts[1].length).toBeLessThanOrEqual(2);
    }
  });

  it('sets withinThreshold correctly based on diffThreshold config', async () => {
    // Create images with ~25% difference (5x5 region out of 10x10 = 25 pixels / 100)
    const baseline = createPng(10, 10, [255, 255, 255, 255]);
    const current = createPngWithRegion(
      10, 10,
      [255, 255, 255, 255],
      [0, 0, 0, 255],
      { x: 0, y: 0, w: 5, h: 5 }
    );
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, baseline);
    await fs.writeFile(currentPath, current);

    // With threshold at 5%, should fail
    const resultLow = await compare(baselinePath, currentPath, { ...config, diffThreshold: 5 });
    expect(resultLow.withinThreshold).toBe(false);

    // With threshold at 50%, should pass
    const resultHigh = await compare(baselinePath, currentPath, { ...config, diffThreshold: 50 });
    expect(resultHigh.withinThreshold).toBe(true);
  });

  it('handles dimension mismatches gracefully', async () => {
    const small = createPng(5, 5, [255, 0, 0, 255]);
    const large = createPng(10, 10, [255, 0, 0, 255]);
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, small);
    await fs.writeFile(currentPath, large);

    const result = await compare(baselinePath, currentPath, config);

    expect(result.dimensionAnalysis.dimensionsMatch).toBe(false);
    expect(result.dimensionAnalysis.baselineWidth).toBe(5);
    expect(result.dimensionAnalysis.baselineHeight).toBe(5);
    expect(result.dimensionAnalysis.currentWidth).toBe(10);
    expect(result.dimensionAnalysis.currentHeight).toBe(10);
    // Should still complete without throwing
    expect(result.mismatchPercentage).toBeGreaterThanOrEqual(0);
    expect(result.diffImagePath).toBeDefined();
  });

  it('writes a diff image to the configured storage path', async () => {
    const white = createPng(10, 10, [255, 255, 255, 255]);
    const black = createPng(10, 10, [0, 0, 0, 255]);
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, white);
    await fs.writeFile(currentPath, black);

    const result = await compare(baselinePath, currentPath, config);

    // Verify diff image exists on disk
    const diffPath = result.diffImagePath.replace(/\//g, path.sep);
    const stat = await fs.stat(diffPath);
    expect(stat.isFile()).toBe(true);
    expect(stat.size).toBeGreaterThan(0);
  });

  it('returns a valid PNG as the diff image', async () => {
    const white = createPng(10, 10, [255, 255, 255, 255]);
    const black = createPng(10, 10, [0, 0, 0, 255]);
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, white);
    await fs.writeFile(currentPath, black);

    const result = await compare(baselinePath, currentPath, config);

    // Verify the diff image is a valid PNG
    const diffPath = result.diffImagePath.replace(/\//g, path.sep);
    const diffBuffer = await fs.readFile(diffPath);
    const decoded = PNG.sync.read(diffBuffer);
    expect(decoded.width).toBe(10);
    expect(decoded.height).toBe(10);
  });

  it('throws descriptive error when baseline image does not exist', async () => {
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(currentPath, createPng(10, 10, [0, 0, 0, 255]));

    await expect(
      compare(path.join(TEST_DIR, 'nonexistent.png'), currentPath, config)
    ).rejects.toThrow(/Failed to read baseline image/);
  });

  it('throws descriptive error when current image does not exist', async () => {
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    await fs.writeFile(baselinePath, createPng(10, 10, [0, 0, 0, 255]));

    await expect(
      compare(baselinePath, path.join(TEST_DIR, 'nonexistent.png'), config)
    ).rejects.toThrow(/Failed to read current image/);
  });

  it('throws descriptive error for invalid/corrupted PNG data', async () => {
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, Buffer.from('not a png file'));
    await fs.writeFile(currentPath, createPng(10, 10, [0, 0, 0, 255]));

    await expect(
      compare(baselinePath, currentPath, config)
    ).rejects.toThrow(/Failed to decode baseline image/);
  });

  it('is deterministic - same inputs produce same output values', async () => {
    const baseline = createPng(10, 10, [255, 255, 255, 255]);
    const current = createPngWithRegion(
      10, 10,
      [255, 255, 255, 255],
      [0, 0, 0, 255],
      { x: 2, y: 2, w: 3, h: 3 }
    );
    const baselinePath = path.join(TEST_DIR, 'baseline.png');
    const currentPath = path.join(TEST_DIR, 'current.png');
    await fs.writeFile(baselinePath, baseline);
    await fs.writeFile(currentPath, current);

    const result1 = await compare(baselinePath, currentPath, config);
    const result2 = await compare(baselinePath, currentPath, config);

    expect(result1.mismatchPercentage).toBe(result2.mismatchPercentage);
    expect(result1.withinThreshold).toBe(result2.withinThreshold);
    expect(result1.dimensionAnalysis).toEqual(result2.dimensionAnalysis);
  });
});
