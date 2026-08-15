/**
 * Unit tests for the Current Sprint orchestrator.
 *
 * All external dependencies are mocked to test the orchestration logic in isolation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { orchestrateCurrentSprint, CurrentSprintDependencies } from './current-sprint.js';
import type { VisionFinding, ScoredFinding } from '../types/index.js';

// Mock fs/promises to avoid real file I/O
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue(Buffer.from('fake-image-data')),
}));

// Mock uuid to produce predictable IDs
vi.mock('uuid', () => ({
  v4: () => 'mock-uuid-1234',
}));

describe('orchestrateCurrentSprint', () => {
  let deps: CurrentSprintDependencies;
  let mockVisionService: any;
  let mockReportService: any;
  let mockReportGenerator: any;
  let mockHistoryStore: any;
  let mockStoreReport: any;

  const mockVisionFindings: VisionFinding[] = [
    {
      category: 'layout',
      status: 'fail',
      issues: [{ description: 'Element overlaps sidebar', location: 'Top-left section' }],
    },
    {
      category: 'alignment',
      status: 'pass',
      issues: [],
    },
    {
      category: 'text_readability',
      status: 'fail',
      issues: [{ description: 'Font too small', location: 'Footer area' }],
    },
    {
      category: 'spacing',
      status: 'pass',
      issues: [],
    },
    {
      category: 'colour_contrast',
      status: 'pass',
      issues: [],
    },
    {
      category: 'missing_extra_elements',
      status: 'pass',
      issues: [],
    },
  ];

  const mockScoredFindings: ScoredFinding[] = [
    {
      category: 'layout',
      description: 'Element overlaps sidebar',
      location: 'Top-left section',
      severityScore: 4,
      severityLabel: 'High',
      justification: 'Overlapping elements block content',
      recommendation: 'Fix CSS positioning to prevent overlap',
    },
    {
      category: 'text_readability',
      description: 'Font too small',
      location: 'Footer area',
      severityScore: 2,
      severityLabel: 'Low',
      justification: 'Small text in non-critical area',
      recommendation: 'Increase font size to 14px minimum',
    },
  ];

  beforeEach(() => {
    mockVisionService = {
      analyzeImage: vi.fn().mockResolvedValue(mockVisionFindings),
      extractText: vi.fn(),
    };

    mockReportService = {
      scoreFindings: vi.fn().mockResolvedValue(mockScoredFindings),
    };

    mockReportGenerator = {
      generate: vi.fn().mockResolvedValue(Buffer.from('<html>report</html>')),
    };

    mockHistoryStore = {
      append: vi.fn().mockResolvedValue(undefined),
      cleanup: vi.fn().mockResolvedValue(undefined),
      list: vi.fn(),
    };

    mockStoreReport = vi.fn().mockResolvedValue({
      id: 'report-id-5678',
      createdAt: '2024-01-15T10:30:00.000Z',
      mode: 'current-sprint',
      filename: 'vqa-report-current-sprint-20240115T103000.html',
      storedPath: './history/reports/vqa-report-current-sprint-20240115T103000.html',
      findingsCount: 2,
      severityDistribution: { 2: 1, 4: 1 },
    });

    deps = {
      visionService: mockVisionService,
      reportService: mockReportService,
      reportGenerator: mockReportGenerator,
      historyStore: mockHistoryStore,
      storeReport: mockStoreReport,
      uploadStoragePath: '/uploads',
    };
  });

  it('should orchestrate the full current-sprint analysis flow', async () => {
    const result = await orchestrateCurrentSprint('file-abc.png', deps);

    expect(result.findings).toEqual(mockScoredFindings);
    expect(result.reportId).toBe('report-id-5678');
  });

  it('should call visionService.analyzeImage with file buffer and path', async () => {
    await orchestrateCurrentSprint('file-abc.png', deps);

    expect(mockVisionService.analyzeImage).toHaveBeenCalledWith(
      Buffer.from('fake-image-data'),
      expect.stringContaining('file-abc.png')
    );
  });

  it('should only score findings with fail status', async () => {
    await orchestrateCurrentSprint('file-abc.png', deps);

    // Only 2 findings with status 'fail' should be passed to scoring
    expect(mockReportService.scoreFindings).toHaveBeenCalledWith([
      { category: 'layout', description: 'Element overlaps sidebar', location: 'Top-left section' },
      { category: 'text_readability', description: 'Font too small', location: 'Footer area' },
    ]);
  });

  it('should generate report with correct mode and findings', async () => {
    await orchestrateCurrentSprint('file-abc.png', deps);

    expect(mockReportGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'current-sprint',
        findings: mockScoredFindings,
      })
    );
  });

  it('should store report with correct parameters', async () => {
    await orchestrateCurrentSprint('file-abc.png', deps);

    expect(mockStoreReport).toHaveBeenCalledWith(
      Buffer.from('<html>report</html>'),
      'current-sprint',
      2,
      { 2: 1, 4: 1 }
    );
  });

  it('should append history record after report is stored', async () => {
    await orchestrateCurrentSprint('file-abc.png', deps);

    expect(mockHistoryStore.append).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'mock-uuid-1234',
        mode: 'current-sprint',
        fileReferences: ['file-abc.png'],
        summaryScores: {
          total: 2,
          bySeverity: { 2: 1, 4: 1 },
        },
        reportId: 'report-id-5678',
      })
    );
  });

  it('should handle zero findings (all pass)', async () => {
    mockVisionService.analyzeImage.mockResolvedValue(
      mockVisionFindings.map((f) => ({ ...f, status: 'pass', issues: [] }))
    );
    mockReportService.scoreFindings.mockResolvedValue([]);

    const result = await orchestrateCurrentSprint('file-abc.png', deps);

    expect(result.findings).toEqual([]);
    expect(mockReportService.scoreFindings).toHaveBeenCalledWith([]);
  });

  it('should propagate vision service errors', async () => {
    mockVisionService.analyzeImage.mockRejectedValue(new Error('Vision API failed'));

    await expect(orchestrateCurrentSprint('file-abc.png', deps)).rejects.toThrow('Vision API failed');
  });

  it('should propagate report service errors', async () => {
    mockReportService.scoreFindings.mockRejectedValue(new Error('Groq API failed'));

    await expect(orchestrateCurrentSprint('file-abc.png', deps)).rejects.toThrow('Groq API failed');
  });
});
