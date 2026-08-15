import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { uploadFile, analyzeNewFeature, analyzeRegression, downloadReport } from './client';

/**
 * Unit tests for the API client.
 *
 * Requirements: 11.5, 11.6, 11.7
 */

describe('API Client', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('uploadFile', () => {
    it('sends file as multipart form data and returns UploadResult', async () => {
      const mockResult = {
        fileId: 'abc-123',
        originalName: 'screenshot.png',
        size: 1024,
        format: 'image/png',
        storedPath: './uploads/abc-123.png',
        uploadedAt: '2024-01-15T10:00:00.000Z',
      };

      mockFetch.mockResolvedValueOnce({
        json: () => Promise.resolve({ success: true, data: mockResult }),
      });

      const file = new File(['fake-content'], 'screenshot.png', { type: 'image/png' });
      const result = await uploadFile(file);

      expect(result).toEqual(mockResult);
      expect(mockFetch).toHaveBeenCalledWith('/api/v1/upload', {
        method: 'POST',
        body: expect.any(FormData),
      });
    });

    it('throws on error response', async () => {
      mockFetch.mockResolvedValueOnce({
        json: () => Promise.resolve({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'File exceeds 5MB limit', details: {} },
        }),
      });

      const file = new File(['x'.repeat(100)], 'big.png', { type: 'image/png' });
      await expect(uploadFile(file)).rejects.toThrow('File exceeds 5MB limit');
    });
  });

  describe('analyzeNewFeature', () => {
    it('sends fileId as JSON and returns findings', async () => {
      const mockData = {
        findings: [
          {
            category: 'layout',
            description: 'Misaligned header',
            location: 'top-left',
            severityScore: 3,
            severityLabel: 'Medium',
            justification: 'Layout issue',
            recommendation: 'Fix alignment',
          },
        ],
        reportId: 'report-1',
      };

      mockFetch.mockResolvedValueOnce({
        json: () => Promise.resolve({ success: true, data: mockData }),
      });

      const result = await analyzeNewFeature('abc-123');

      expect(result).toEqual(mockData);
      expect(mockFetch).toHaveBeenCalledWith('/api/v1/analyze/new-feature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: 'abc-123' }),
      });
    });

    it('throws on analysis error', async () => {
      mockFetch.mockResolvedValueOnce({
        json: () => Promise.resolve({
          success: false,
          error: { code: 'VISION_API_ERROR', message: 'Jina API unavailable', details: {} },
        }),
      });

      await expect(analyzeNewFeature('abc-123')).rejects.toThrow('Jina API unavailable');
    });
  });

  describe('analyzeRegression', () => {
    it('sends baseline, current, and mode as JSON', async () => {
      const mockData = {
        findings: [],
        reportId: 'report-2',
      };

      mockFetch.mockResolvedValueOnce({
        json: () => Promise.resolve({ success: true, data: mockData }),
      });

      const result = await analyzeRegression('base-1', 'curr-1', 'pixel');

      expect(result).toEqual(mockData);
      expect(mockFetch).toHaveBeenCalledWith('/api/v1/analyze/regression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baselineFileId: 'base-1', currentFileId: 'curr-1', mode: 'pixel' }),
      });
    });
  });

  describe('downloadReport', () => {
    it('fetches report and triggers download', async () => {
      const mockBlob = new Blob(['<html></html>'], { type: 'text/html' });
      const mockUrl = 'blob:http://localhost/fake-blob';

      vi.stubGlobal('URL', {
        createObjectURL: vi.fn(() => mockUrl),
        revokeObjectURL: vi.fn(),
      });

      const mockLink = {
        href: '',
        download: '',
        click: vi.fn(),
      };
      vi.spyOn(document, 'createElement').mockReturnValue(mockLink as unknown as HTMLElement);
      vi.spyOn(document.body, 'appendChild').mockImplementation(() => mockLink as unknown as HTMLElement);
      vi.spyOn(document.body, 'removeChild').mockImplementation(() => mockLink as unknown as HTMLElement);

      mockFetch.mockResolvedValueOnce({
        ok: true,
        blob: () => Promise.resolve(mockBlob),
        headers: new Headers({ 'Content-Disposition': 'attachment; filename="vqa-report-pixel-20240115.html"' }),
      });

      await downloadReport('report-1');

      expect(mockFetch).toHaveBeenCalledWith('/api/v1/reports/report-1/download');
      expect(mockLink.click).toHaveBeenCalled();
      expect(mockLink.download).toBe('vqa-report-pixel-20240115.html');
    });

    it('throws on failed download', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false });

      await expect(downloadReport('bad-id')).rejects.toThrow('Failed to download report');
    });
  });
});
