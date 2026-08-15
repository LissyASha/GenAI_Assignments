/**
 * Report_Generator — Produces self-contained HTML reports using Handlebars templates.
 *
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11
 */

import Handlebars from 'handlebars';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReportData } from '../types/index.js';

// ─── Severity Metadata ───────────────────────────────────────────────────────

interface SeverityInfo {
  label: string;
  color: string;
}

const SEVERITY_MAP: Record<number, SeverityInfo> = {
  1: { label: 'Info', color: '#94a3b8' },
  2: { label: 'Low', color: '#3b82f6' },
  3: { label: 'Medium', color: '#f59e0b' },
  4: { label: 'High', color: '#ef4444' },
  5: { label: 'Critical', color: '#7c2d12' },
};

// ─── SVG Pie Chart Generator ─────────────────────────────────────────────────

interface SeverityDistribution {
  score: number;
  count: number;
  color: string;
  label: string;
}

function computeSeverityDistribution(findings: ReportData['findings']): SeverityDistribution[] {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const f of findings) {
    const score = Math.min(5, Math.max(1, Math.round(f.severityScore)));
    counts[score] = (counts[score] || 0) + 1;
  }

  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([score, count]) => ({
      score: Number(score),
      count,
      color: SEVERITY_MAP[Number(score)]?.color ?? '#64748b',
      label: SEVERITY_MAP[Number(score)]?.label ?? 'Unknown',
    }));
}

function generatePieChartSvg(distribution: SeverityDistribution[], total: number): string {
  if (total === 0) return '';

  // If only one category, render a full circle
  if (distribution.length === 1) {
    const d = distribution[0];
    return `<circle cx="100" cy="100" r="80" fill="${d.color}" />
      <text x="100" y="105" text-anchor="middle" fill="#fff" font-size="14" font-weight="bold">${d.count}</text>`;
  }

  const slices: string[] = [];
  let currentAngle = -90; // start at top

  for (const d of distribution) {
    const sliceAngle = (d.count / total) * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sliceAngle;

    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;

    const x1 = 100 + 80 * Math.cos(startRad);
    const y1 = 100 + 80 * Math.sin(startRad);
    const x2 = 100 + 80 * Math.cos(endRad);
    const y2 = 100 + 80 * Math.sin(endRad);

    const largeArc = sliceAngle > 180 ? 1 : 0;

    const pathData = `M 100 100 L ${x1} ${y1} A 80 80 0 ${largeArc} 1 ${x2} ${y2} Z`;
    slices.push(`<path d="${pathData}" fill="${d.color}" stroke="#fff" stroke-width="1.5"/>`);

    currentAngle = endAngle;
  }

  return slices.join('\n        ');
}

// ─── Handlebars Helpers ──────────────────────────────────────────────────────

Handlebars.registerHelper('addOne', (index: number) => index + 1);

// ─── Template Loading ────────────────────────────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const TEMPLATE_PATH = join(__dirname, '..', 'templates', 'report.hbs');

let compiledTemplate: Handlebars.TemplateDelegate | null = null;

function getTemplate(): Handlebars.TemplateDelegate {
  if (!compiledTemplate) {
    const source = readFileSync(TEMPLATE_PATH, 'utf-8');
    compiledTemplate = Handlebars.compile(source);
  }
  return compiledTemplate;
}

// ─── Report Generator Class ─────────────────────────────────────────────────

export class ReportGenerator {
  /**
   * Generates a self-contained HTML report as a Buffer.
   */
  async generate(data: ReportData): Promise<Buffer> {
    const template = getTemplate();

    // Compute severity distribution for the pie chart
    const distribution = computeSeverityDistribution(data.findings);
    const total = data.findings.length;
    const pieChartSvg = generatePieChartSvg(distribution, total);

    // Build legend data
    const severityLegend = distribution.map((d) => ({
      color: d.color,
      label: d.label,
      count: d.count,
    }));

    // Render template
    const html = template({
      ...data,
      hasFindings: data.findings.length > 0,
      hasRecommendations: data.recommendations.length > 0,
      pieChartSvg,
      severityLegend,
    });

    return Buffer.from(html, 'utf-8');
  }
}

// ─── Factory Function ────────────────────────────────────────────────────────

export function createReportGenerator(): ReportGenerator {
  return new ReportGenerator();
}
