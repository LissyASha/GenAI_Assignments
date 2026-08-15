import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingIndicator } from './LoadingIndicator';

describe('LoadingIndicator', () => {
  it('shows uploading message', () => {
    render(<LoadingIndicator phase="uploading" />);
    expect(screen.getByText('Uploading image…')).toBeInTheDocument();
  });

  it('shows analyzing message', () => {
    render(<LoadingIndicator phase="analyzing" />);
    expect(screen.getByText('Analyzing screenshot…')).toBeInTheDocument();
  });

  it('shows generating-report message', () => {
    render(<LoadingIndicator phase="generating-report" />);
    expect(screen.getByText('Generating report…')).toBeInTheDocument();
  });

  it('has role="status" for accessibility', () => {
    render(<LoadingIndicator phase="uploading" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('has aria-live="polite" for screen readers', () => {
    render(<LoadingIndicator phase="analyzing" />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });
});
