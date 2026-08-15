import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Results } from './Results';
import type { AnalysisResults } from '../types';

// Mock the API client
vi.mock('../api/client', () => ({
  downloadReport: vi.fn().mockResolvedValue(undefined),
}));

describe('Results', () => {
  const mockResults: AnalysisResults = {
    findings: [
      {
        category: 'layout',
        description: 'Header misaligned',
        location: 'top-left corner',
        severityScore: 5,
        severityLabel: 'Critical',
        justification: 'Breaks visual hierarchy',
        recommendation: 'Fix header alignment',
      },
      {
        category: 'spacing',
        description: 'Inconsistent padding',
        location: 'main content area',
        severityScore: 3,
        severityLabel: 'Medium',
        justification: 'Readability issue',
        recommendation: 'Normalize padding',
      },
      {
        category: 'colour_contrast',
        description: 'Low contrast text',
        location: 'footer',
        severityScore: 4,
        severityLabel: 'High',
        justification: 'Accessibility concern',
        recommendation: 'Increase contrast ratio',
      },
    ],
    reportId: 'report-123',
  };

  it('displays total findings count', () => {
    render(<Results results={mockResults} />);

    expect(screen.getByText(/3/)).toBeInTheDocument();
    expect(screen.getByText(/findings detected/i)).toBeInTheDocument();
  });

  it('groups findings by severity (Critical → Info)', () => {
    render(<Results results={mockResults} />);

    const groupTitles = screen.getAllByRole('heading', { level: 3 });
    const titleTexts = groupTitles.map(h => h.textContent);

    // Critical should come before High which should come before Medium
    const criticalIndex = titleTexts.findIndex(t => t?.includes('Critical'));
    const highIndex = titleTexts.findIndex(t => t?.includes('High'));
    const mediumIndex = titleTexts.findIndex(t => t?.includes('Medium'));

    expect(criticalIndex).toBeLessThan(highIndex);
    expect(highIndex).toBeLessThan(mediumIndex);
  });

  it('displays finding details: category, description, location', () => {
    render(<Results results={mockResults} />);

    expect(screen.getByText('Header misaligned')).toBeInTheDocument();
    expect(screen.getByText(/top-left corner/)).toBeInTheDocument();
    expect(screen.getByText('layout')).toBeInTheDocument();
  });

  it('renders severity badges', () => {
    render(<Results results={mockResults} />);

    // Severity badges appear in summary and in each card
    const criticalBadges = screen.getAllByText('Critical');
    expect(criticalBadges.length).toBeGreaterThan(0);
  });

  it('shows download report button', () => {
    render(<Results results={mockResults} />);

    const downloadBtn = screen.getByRole('button', { name: /download html report/i });
    expect(downloadBtn).toBeInTheDocument();
  });

  it('calls downloadReport on button click', async () => {
    const { downloadReport } = await import('../api/client');
    const user = userEvent.setup();

    render(<Results results={mockResults} />);

    const downloadBtn = screen.getByRole('button', { name: /download html report/i });
    await user.click(downloadBtn);

    expect(downloadReport).toHaveBeenCalledWith('report-123');
  });

  it('displays empty message when no findings', () => {
    const emptyResults: AnalysisResults = {
      findings: [],
      reportId: 'report-empty',
    };

    render(<Results results={emptyResults} />);

    expect(screen.getByText(/no issues detected/i)).toBeInTheDocument();
  });
});
