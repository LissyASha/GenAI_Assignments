/**
 * Unit tests for the Regression orchestrator.
 *
 * All external dependencies are mocked to test the orchestration logic in isolation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { orchestrateRegression, RegressionDependencies, RegressionMode } from './regression.js';
import type { PixelComparisonResult, ScoredFinding } from '../types/index.js';
import type { TextExtractionResult } from '../services/text-extractor.js';
import type { HybridAnalysisResult } from '../services/hybrid-analyzer.js';

// Mock fs/promises to avoid real file I/O
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue(Buffer.from('fake-image-data')),
}));

// Mock uuid to produce predictable IDs
vi.mock('uuid', () => ({
  v4: () => 'mock-uuid-5678',
}));

describe('orchestrateRegression', () => {
  let deps: RegressionDependencies;
  let mockReportService: any;
  let mockReportGenerator: any;
  let mockHistoryStore: any;
  let mockStoreReport: any;
  let mockPixelCompare: any;
  let mockTextExtractor: any;
  let mockHybridAnalyzer: any;

  const mockPixelResult: PixelComparisonResult = {
    diffImagePath: '/storage/diff_abc.png',
    mismatchPercentage: 12.5,
    withinThreshold: false,
    dimensionAnalysis: {
      baselineWidth: 1920,
      baselineHeight: 1080,
      currentWidth: 1920,
      currentHeight: 1080,
      dimensionsMatch: true,
    },
  };

  const mockTextResult: TextExtractionResult = {
    baselineText: 'Hello World\nLine 2',
    currentText: 'Hello World\nLine 2 modified\nLine 3 added',
    diff: {
      lines: [
        { type: 'unchanged', lineNumber: 1, content: 'Hello World' },
        { type: 'modified', lineNumber: 2, content: 'Line 2 modified' },
        { type: 'added', lineNumber: 3, content: 'Line 3 added' },
      ],
      summary: { totalAdded: 1, totalRemoved: 0, totalModified: 1 },
    },
    skipped: false,
  };

  const mockHybridResult: HybridAnalysisResult = {
    pixelDiff: mockPixelResult,
    textDiff: mockTextResult,
    executionTimeMs: 450,
    partial: false,
  };

  const mockScoredFindings: ScoredFinding[] = [
    {
      category: 'layout',
      description: 'Pixel mismatch of 12.5% exceeds threshold of 5%',
      location: 'Full page comparison',
      severityScore: 4,
      severityLabel: 'High',
      justification: 'Significant visual differences detected',
      recommendation: 'Review layout changes',
    },
  ];

  beforeEach(() => {
    mockReportService = {
      scoreFindings: vi.fn().mockResolvedValue(mockScoredFindings),
    };

    mockReportGenerator = {
      generate: vi.fn().mockResolvedValue(Buffer.from('<html>regression report</html>')),
    };

    mockHistoryStore = {
      append: vi.fn().mockResolvedValue(undefined),
      cleanup: vi.fn().mockResolvedValue(undefined),
      list: vi.fn(),
    };

    mockStoreReport = vi.fn().mockResolvedValue({
      id: 'report-id-regression',
      createdAt: '2024-01-15T10:30:00.000Z',
      mode: 'pixel',
      filename: 'vqa-report-pixel-20240115T103000.html',
      storedPath: './history/reports/vqa-report-pixel-20240115T103000.html',
      findingsCount: 1,
      severityDistribution: { 4: 1 },
    });

    mockPixelCompare = vi.fn().mockResolvedValue(mockPixelResult);

    mockTextExtractor = {
      extractFromPair: vi.fn().mockResolvedValue(mockTextResult),
    };

    mockHybridAnalyzer = {
      analyze: vi.fn().mockResolvedValue(mockHybridResult),
    };

    deps = {
      reportService: mockReportService,
      reportGenerator: mockReportGenerator,
      historyStore: mockHistoryStore,
      storeReport: mockStoreReport,
      pixelCompare: mockPixelCompare,
      textExtractor: mockTextExtractor,
      hybridAnalyzer: mockHybridAnalyzer,
      uploadStoragePath: '/uploads',
      pixelDiffThreshold: 5,
    };
  });

  describe('pixel mode', () => {
    it('should orchestrate pixel comparison flow', async () => {
      const result = await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(result.reportId).toBe('report-id-regression');
      expect(result.results.pixelDiff).toEqual(mockPixelResult);
      expect(result.results.scoredFindings).toEqual(mockScoredFindings);
    });

    it('should call pixelCompare with correct file paths', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockPixelCompare).toHaveBeenCalledWith(
        expect.stringContaining('baseline-id.png'),
        expect.stringContaining('current-id.png')
      );
    });

    it('should build findings for pixel mismatch exceeding threshold', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockReportService.scoreFindings).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            category: 'layout',
            description: expect.stringContaining('12.5%'),
          }),
        ])
      );
    });

    it('should produce no findings when pixel diff is within threshold', async () => {
      mockPixelCompare.mockResolvedValue({
        ...mockPixelResult,
        mismatchPercentage: 2.0,
        withinThreshold: true,
      });
      mockReportService.scoreFindings.mockResolvedValue([]);

      const result = await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockReportService.scoreFindings).toHaveBeenCalledWith([]);
      expect(result.results.scoredFindings).toEqual([]);
    });

    it('should include dimension mismatch finding', async () => {
      mockPixelCompare.mockResolvedValue({
        ...mockPixelResult,
        dimensionAnalysis: {
          ...mockPixelResult.dimensionAnalysis,
          currentWidth: 1024,
          currentHeight: 768,
          dimensionsMatch: false,
        },
      });

      await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockReportService.scoreFindings).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            description: expect.stringContaining('dimensions differ'),
          }),
        ])
      );
    });
  });

  describe('text-diff mode', () => {
    it('should orchestrate text extraction diff flow', async () => {
      const result = await orchestrateRegression('baseline-id.png', 'current-id.png', 'text-diff', deps);

      expect(result.reportId).toBe('report-id-regression');
      expect(result.results.textExtraction).toEqual(mockTextResult);
    });

    it('should call textExtractor.extractFromPair with correct paths', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'text-diff', deps);

      expect(mockTextExtractor.extractFromPair).toHaveBeenCalledWith(
        expect.stringContaining('baseline-id.png'),
        expect.stringContaining('current-id.png')
      );
    });

    it('should build findings from text diff summary', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'text-diff', deps);

      expect(mockReportService.scoreFindings).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            category: 'text_readability',
            description: expect.stringContaining('added'),
          }),
          expect.objectContaining({
            category: 'text_readability',
            description: expect.stringContaining('modified'),
          }),
        ])
      );
    });

    it('should produce no findings when text extraction is skipped', async () => {
      mockTextExtractor.extractFromPair.mockResolvedValue({
        baselineText: '',
        currentText: '',
        diff: null,
        skipped: true,
      });
      mockReportService.scoreFindings.mockResolvedValue([]);

      const result = await orchestrateRegression('baseline-id.png', 'current-id.png', 'text-diff', deps);

      expect(mockReportService.scoreFindings).toHaveBeenCalledWith([]);
      expect(result.results.scoredFindings).toEqual([]);
    });
  });

  describe('hybrid mode', () => {
    it('should orchestrate hybrid analysis flow', async () => {
      const result = await orchestrateRegression('baseline-id.png', 'current-id.png', 'hybrid', deps);

      expect(result.reportId).toBe('report-id-regression');
      expect(result.results.hybridResult).toEqual(mockHybridResult);
    });

    it('should call hybridAnalyzer.analyze with correct paths', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'hybrid', deps);

      expect(mockHybridAnalyzer.analyze).toHaveBeenCalledWith(
        expect.stringContaining('baseline-id.png'),
        expect.stringContaining('current-id.png')
      );
    });

    it('should build findings from both pixel and text results in hybrid mode', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'hybrid', deps);

      const callArgs = mockReportService.scoreFindings.mock.calls[0][0];
      // Should include pixel finding (mismatch exceeds threshold)
      expect(callArgs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ category: 'layout' }),
        ])
      );
      // Should include text findings
      expect(callArgs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ category: 'text_readability' }),
        ])
      );
    });
  });

  describe('history persistence', () => {
    it('should append history record after report is stored', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockHistoryStore.append).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'mock-uuid-5678',
          mode: 'pixel',
          fileReferences: ['baseline-id.png', 'current-id.png'],
          reportId: 'report-id-regression',
        })
      );
    });

    it('should include severity distribution in history record', async () => {
      await orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps);

      expect(mockHistoryStore.append).toHaveBeenCalledWith(
        expect.objectContaining({
          summaryScores: {
            total: 1,
            bySeverity: { 4: 1 },
          },
        })
      );
    });
  });

  describe('error propagation', () => {
    it('should propagate pixel comparison errors', async () => {
      mockPixelCompare.mockRejectedValue(new Error('Image read failed'));

      await expect(
        orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps)
      ).rejects.toThrow('Image read failed');
    });

    it('should propagate text extractor errors', async () => {
      mockTextExtractor.extractFromPair.mockRejectedValue(new Error('OCR failed'));

      await expect(
        orchestrateRegression('baseline-id.png', 'current-id.png', 'text-diff', deps)
      ).rejects.toThrow('OCR failed');
    });

    it('should propagate hybrid analyzer errors', async () => {
      mockHybridAnalyzer.analyze.mockRejectedValue(new Error('Both analyses failed'));

      await expect(
        orchestrateRegression('baseline-id.png', 'current-id.png', 'hybrid', deps)
      ).rejects.toThrow('Both analyses failed');
    });

    it('should propagate report service errors', async () => {
      mockReportService.scoreFindings.mockRejectedValue(new Error('Groq timeout'));

      await expect(
        orchestrateRegression('baseline-id.png', 'current-id.png', 'pixel', deps)
      ).rejects.toThrow('Groq timeout');
    });
  });
});
