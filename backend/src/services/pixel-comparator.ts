import fs from 'fs/promises';
import path from 'path';
import { createRequire } from 'module';
import { v4 as uuidv4 } from 'uuid';
import { PNG } from 'pngjs';
import type { PixelComparisonResult } from '../types/index.js';

/**
 * Pixel Comparator Service for deterministic pixel-level image comparison.
 *
 * Uses pixelmatch (pure JavaScript) for pixel comparison and pngjs for PNG
 * encoding/decoding. This provides the same deterministic, LLM-free comparison
 * as Resemble.js without requiring native canvas bindings.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
 */

// pixelmatch is a CJS default export — use createRequire for ESM compatibility
const require = createRequire(import.meta.url);
const pixelmatch: (
  img1: Buffer | Uint8Array,
  img2: Buffer | Uint8Array,
  output: Buffer | Uint8Array | null,
  width: number,
  height: number,
  options?: { threshold?: number; includeAA?: boolean; alpha?: number; diffColor?: [number, number, number]; diffColorAlt?: [number, number, number] }
) => number = require('pixelmatch');

/**
 * Configuration for the pixel comparison.
 */
export interface PixelComparatorConfig {
  diffThreshold: number;   // 0–100 percentage
  storagePath: string;     // directory to store diff images
}

/**
 * Decodes a PNG image buffer into raw RGBA pixel data with dimensions.
 */
function decodePng(buffer: Buffer): { data: Uint8Array; width: number; height: number } {
  const png = PNG.sync.read(buffer);
  return {
    data: new Uint8Array(png.data),
    width: png.width,
    height: png.height,
  };
}

/**
 * Encodes raw RGBA pixel data into a PNG buffer.
 */
function encodePng(data: Uint8Array, width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  return PNG.sync.write(png);
}

/**
 * Compares two images pixel-by-pixel and returns a structured result.
 *
 * @param baselinePath - Absolute or relative path to the baseline image file (PNG)
 * @param currentPath - Absolute or relative path to the current image file (PNG)
 * @param config - Comparison configuration (threshold and storage path)
 * @returns PixelComparisonResult with diff image path, mismatch percentage, and dimension analysis
 * @throws Error if images cannot be read or comparison fails
 */
export async function compare(
  baselinePath: string,
  currentPath: string,
  config: PixelComparatorConfig
): Promise<PixelComparisonResult> {
  // Read both images from disk
  let baselineBuffer: Buffer;
  let currentBuffer: Buffer;

  try {
    baselineBuffer = await fs.readFile(baselinePath);
  } catch (err) {
    throw new Error(
      `Failed to read baseline image at "${baselinePath}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  try {
    currentBuffer = await fs.readFile(currentPath);
  } catch (err) {
    throw new Error(
      `Failed to read current image at "${currentPath}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // Decode PNG images
  let baseline: { data: Uint8Array; width: number; height: number };
  let current: { data: Uint8Array; width: number; height: number };

  try {
    baseline = decodePng(baselineBuffer);
  } catch (err) {
    throw new Error(
      `Failed to decode baseline image: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  try {
    current = decodePng(currentBuffer);
  } catch (err) {
    throw new Error(
      `Failed to decode current image: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // Determine comparison canvas size (use max of both dimensions)
  const compWidth = Math.max(baseline.width, current.width);
  const compHeight = Math.max(baseline.height, current.height);

  // If dimensions differ, pad the smaller image with transparent pixels
  const baselineData = padImage(baseline.data, baseline.width, baseline.height, compWidth, compHeight);
  const currentData = padImage(current.data, current.width, current.height, compWidth, compHeight);

  // Create diff output buffer
  const diffData = new Uint8Array(compWidth * compHeight * 4);

  // Perform pixel comparison
  let mismatchCount: number;

  try {
    mismatchCount = pixelmatch(
      baselineData,
      currentData,
      diffData,
      compWidth,
      compHeight,
      {
        threshold: 0.1,         // color similarity threshold (0 = exact, 1 = any)
        includeAA: false,       // skip anti-aliased pixels
        alpha: 0.1,             // blending factor of unchanged pixels in diff
        diffColor: [255, 0, 255], // magenta for diff pixels
      }
    );
  } catch (err) {
    throw new Error(
      `Pixel comparison failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // Calculate mismatch percentage, rounded to 2 decimal places
  const totalPixels = compWidth * compHeight;
  const rawPercentage = (mismatchCount / totalPixels) * 100;
  const mismatchPercentage = Math.round(rawPercentage * 100) / 100;

  // Determine if within threshold
  const withinThreshold = mismatchPercentage <= config.diffThreshold;

  // Check if dimensions match
  const dimensionsMatch = baseline.width === current.width && baseline.height === current.height;

  // Ensure storage directory exists
  await fs.mkdir(config.storagePath, { recursive: true });

  // Write the diff image to storage path with UUID-based filename
  const diffFilename = `diff_${uuidv4()}.png`;
  const diffImagePath = path.join(config.storagePath, diffFilename);

  try {
    const diffPngBuffer = encodePng(diffData, compWidth, compHeight);
    await fs.writeFile(diffImagePath, diffPngBuffer);
  } catch (err) {
    throw new Error(
      `Failed to write diff image to "${diffImagePath}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const result: PixelComparisonResult = {
    diffImagePath: diffImagePath.replace(/\\/g, '/'),
    mismatchPercentage,
    withinThreshold,
    dimensionAnalysis: {
      baselineWidth: baseline.width,
      baselineHeight: baseline.height,
      currentWidth: current.width,
      currentHeight: current.height,
      dimensionsMatch,
    },
  };

  return result;
}

/**
 * Pads an image's pixel data to fit a larger canvas size.
 * New pixels are filled with transparent black (0, 0, 0, 0).
 */
function padImage(
  data: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  destWidth: number,
  destHeight: number
): Uint8Array {
  if (srcWidth === destWidth && srcHeight === destHeight) {
    return data;
  }

  const padded = new Uint8Array(destWidth * destHeight * 4);

  for (let y = 0; y < srcHeight; y++) {
    const srcOffset = y * srcWidth * 4;
    const destOffset = y * destWidth * 4;
    padded.set(data.subarray(srcOffset, srcOffset + srcWidth * 4), destOffset);
  }

  return padded;
}
