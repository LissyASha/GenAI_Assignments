/**
 * Unit tests for Report_Generator
 *
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11
 */

import { describe, it, expect } from 'vitest';
import { ReportGenerator, createReportGenerator } from './report-generator.js';
import type { ReportData, ScoredFinding } from '../types/index.js';

// ─── Test Helpers ────────────────────────────────────────────────────────────

function buildFinding(overrides: Partial<ScoredFinding> = {}): ScoredFinding {
  return {
    category: 'layout',
    description: 'Element misaligned by 4px',
    location: 'header > nav',
    severityScore: 3,
    severityLabel: 'Medium',
    justification: 'Visible misalignment impacts UX',
    recommendation: 'Adjust CSS margin',
    ...overrides,
  };
}

function buildReportData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    timestamp: '2024-06-15T10:30:00.000Z',
    mode: 'current-sprint',
    thresholds: {
      pixelDiffThreshold: 5,
      severityScale: '1-5',
    },
    findings: [
      buildFinding(),
      buildFinding({ severityScore: 5, severityLabel: 'Critical', category: 'colour_contrast', description: 'Insufficient contrast ratio' }),
    ],
    recommendations: ['Fix header alignment', 'Increase contrast ratio to 4.5:1'],
    ...overrides,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ReportGenerator', () => {
  const generator = new ReportGenerator();

  describe('generate()', () => {
    it('returns a Buffer containing valid HTML', async () => {
      const data = buildReportData();
      const result = await generator.generate(data);

      expect(result).toBeInstanceOf(Buffer);

      const html = result.toString('utf-8');
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('</html>');
    });

    it('includes summary header with timestamp, mode, and thresholds', async () => {
      const data = buildReportData();
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('2024-06-15T10:30:00.000Z');
      expect(html).toContain('current-sprint');
      expect(html).toContain('5%');
      expect(html).toContain('1-5');
    });

    it('includes findings table with description, category, severity, and location', async () => {
      const data = buildReportData();
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('Element misaligned by 4px');
      expect(html).toContain('layout');
      expect(html).toContain('header &gt; nav');
      expect(html).toContain('3 — Medium');
      expect(html).toContain('Insufficient contrast ratio');
      expect(html).toContain('colour_contrast');
      expect(html).toContain('5 — Critical');
    });

    it('includes recommendations section', async () => {
      const data = buildReportData();
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('Recommendations');
      expect(html).toContain('Fix header alignment');
      expect(html).toContain('Increase contrast ratio to 4.5:1');
    });

    it('includes SVG pie chart for severity distribution', async () => {
      const data = buildReportData();
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('<svg');
      expect(html).toContain('pie chart');
      // Should contain path elements for slices
      expect(html).toContain('<path');
    });

    it('is self-contained — no external URLs', async () => {
      const data = buildReportData({
        images: {
          baseline: 'iVBORw0KGgo=',
          current: 'iVBORw0KGgo=',
          diff: 'iVBORw0KGgo=',
        },
      });
      const html = (await generator.generate(data)).toString('utf-8');

      // No external script/link/img src references
      expect(html).not.toMatch(/src=["']https?:\/\//);
      expect(html).not.toMatch(/href=["']https?:\/\//);
      expect(html).not.toMatch(/url\(["']?https?:\/\//);
    });

    it('embeds base64 images for regression mode', async () => {
      const data = buildReportData({
        mode: 'pixel',
        images: {
          baseline: 'AAAA',
          current: 'BBBB',
          diff: 'CCCC',
        },
      });
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('data:image/png;base64,AAAA');
      expect(html).toContain('data:image/png;base64,BBBB');
      expect(html).toContain('data:image/png;base64,CCCC');
      expect(html).toContain('Baseline');
      expect(html).toContain('Current');
      expect(html).toContain('Diff');
    });

    it('does not render images section when no images provided', async () => {
      const data = buildReportData({ images: undefined });
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).not.toContain('Image Comparison');
      expect(html).not.toContain('data:image/png;base64');
    });

    it('shows appropriate message when zero findings', async () => {
      const data = buildReportData({ findings: [], recommendations: [] });
      const html = (await generator.generate(data)).toString('utf-8');

      expect(html).toContain('No issues found');
      expect(html).not.toContain('<table');
      expect(html).not.toContain('Severity Distribution');
    });

    it('handles all analysis modes', async () => {
      const modes = ['current-sprint', 'pixel', 'text-diff', 'hybrid'] as const;
      for (const mode of modes) {
        const data = buildReportData({ mode });
        const html = (await generator.generate(data)).toString('utf-8');
        expect(html).toContain(mode);
      }
    });

    it('renders single-category pie chart as a circle', async () => {
      const data = buildReportData({
        findings: [buildFinding({ severityScore: 2 }), buildFinding({ severityScore: 2 })],
      });
      const html = (await generator.generate(data)).toString('utf-8');

      // Single category → circle element
      expect(html).toContain('<circle');
    });
  });

  describe('createReportGenerator()', () => {
    it('returns a ReportGenerator instance', () => {
      const gen = createReportGenerator();
      expect(gen).toBeInstanceOf(ReportGenerator);
    });
  });
});
