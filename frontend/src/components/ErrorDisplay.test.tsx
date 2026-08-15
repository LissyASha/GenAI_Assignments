import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorDisplay } from './ErrorDisplay';
import { AppProvider } from '../context/AppContext';
import type { AppState } from '../types';

function renderWithState(state: AppState, onRetry = vi.fn()) {
  return render(
    <AppProvider initialState={state}>
      <ErrorDisplay onRetry={onRetry} />
    </AppProvider>
  );
}

const baseState: AppState = {
  workflow: 'current-sprint',
  analysisMode: null,
  uploadedFiles: [],
  analysisStatus: 'idle',
  results: null,
  error: null,
  menuConfig: {
    currentSprintEnabled: true,
    regressionEnabled: true,
    modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
  },
};

describe('ErrorDisplay', () => {
  it('renders nothing when there is no error', () => {
    const { container } = renderWithState(baseState);
    expect(container.querySelector('.error-display')).not.toBeInTheDocument();
  });

  it('renders nothing when status is not error', () => {
    const state: AppState = { ...baseState, error: 'Something failed', analysisStatus: 'idle' };
    const { container } = renderWithState(state);
    expect(container.querySelector('.error-display')).not.toBeInTheDocument();
  });

  it('displays error message when status is error', () => {
    const state: AppState = { ...baseState, error: 'Upload failed: file too large', analysisStatus: 'error' };
    renderWithState(state);
    expect(screen.getByText('Upload failed: file too large')).toBeInTheDocument();
  });

  it('has role="alert" for accessibility', () => {
    const state: AppState = { ...baseState, error: 'Connection failed', analysisStatus: 'error' };
    renderWithState(state);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('calls onRetry when retry button is clicked', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    const state: AppState = { ...baseState, error: 'Analysis timed out', analysisStatus: 'error' };

    renderWithState(state, onRetry);

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    await user.click(retryBtn);

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
