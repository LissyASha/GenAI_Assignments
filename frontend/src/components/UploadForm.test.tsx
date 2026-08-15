import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { UploadForm } from './UploadForm';
import { AppProvider } from '../context/AppContext';
import type { AppState } from '../types';
import { initialState } from '../context/AppContext';

/**
 * Tests for UploadForm component.
 *
 * Validates: Requirements 2.2, 2.3, 11.4, 11.8
 */

function renderWithState(stateOverrides: Partial<AppState> = {}) {
  const state: AppState = { ...initialState, ...stateOverrides };
  return render(
    <AppProvider initialState={state}>
      <UploadForm />
    </AppProvider>
  );
}

function createMockFile(name: string, size: number, type: string): File {
  const buffer = new ArrayBuffer(size);
  return new File([buffer], name, { type });
}

describe('UploadForm', () => {
  describe('rendering', () => {
    it('renders nothing when no workflow is selected', () => {
      renderWithState({ workflow: null });
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
    });

    it('renders single file input for current-sprint workflow', () => {
      renderWithState({ workflow: 'current-sprint' });
      expect(screen.getByLabelText('Screenshot Image')).toBeInTheDocument();
      expect(screen.queryByLabelText('Baseline Image')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Current Image')).not.toBeInTheDocument();
    });

    it('renders dual file inputs and mode selector for regression workflow', () => {
      renderWithState({ workflow: 'regression' });
      expect(screen.getByLabelText('Baseline Image')).toBeInTheDocument();
      expect(screen.getByLabelText('Current Image')).toBeInTheDocument();
      expect(screen.getByText('Comparison Mode')).toBeInTheDocument();
    });

    it('shows all three regression modes when all are enabled', () => {
      renderWithState({ workflow: 'regression' });
      expect(screen.getByLabelText('Pixel-by-Pixel')).toBeInTheDocument();
      expect(screen.getByLabelText('Text-Extraction Diff')).toBeInTheDocument();
      expect(screen.getByLabelText('Hybrid')).toBeInTheDocument();
    });

    it('hides disabled regression modes based on menuConfig', () => {
      renderWithState({
        workflow: 'regression',
        menuConfig: {
          currentSprintEnabled: true,
          regressionEnabled: true,
          modes: {
            pixelEnabled: true,
            textEnabled: false,
            hybridEnabled: false,
          },
        },
      });
      expect(screen.getByLabelText('Pixel-by-Pixel')).toBeInTheDocument();
      expect(screen.queryByLabelText('Text-Extraction Diff')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Hybrid')).not.toBeInTheDocument();
    });
  });

  describe('file size validation', () => {
    it('shows error when file exceeds 5MB in current-sprint mode', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const largeFile = createMockFile('large.png', 6 * 1024 * 1024, 'image/png');

      await userEvent.upload(input, largeFile);

      expect(screen.getByRole('alert')).toHaveTextContent('exceeds the 5 MB size limit');
    });

    it('does not show error when file is exactly 5MB', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const exactFile = createMockFile('exact.png', 5 * 1024 * 1024, 'image/png');

      await userEvent.upload(input, exactFile);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows error for oversized baseline image in regression mode', async () => {
      renderWithState({ workflow: 'regression' });
      const input = screen.getByLabelText('Baseline Image');
      const largeFile = createMockFile('large.png', 10 * 1024 * 1024, 'image/png');

      await userEvent.upload(input, largeFile);

      expect(screen.getByRole('alert')).toHaveTextContent('exceeds the 5 MB size limit');
    });
  });

  describe('file format validation', () => {
    it('shows error for unsupported file format', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const gifFile = createMockFile('image.gif', 1024, 'image/gif');

      // Use fireEvent.change directly since userEvent.upload respects the accept attribute
      fireEvent.change(input, { target: { files: [gifFile] } });

      expect(screen.getByRole('alert')).toHaveTextContent('unsupported format');
    });

    it('accepts PNG files without errors', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const pngFile = createMockFile('image.png', 1024, 'image/png');

      await userEvent.upload(input, pngFile);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('accepts JPEG files without errors', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const jpegFile = createMockFile('image.jpg', 1024, 'image/jpeg');

      await userEvent.upload(input, jpegFile);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('accepts WebP files without errors', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const webpFile = createMockFile('image.webp', 1024, 'image/webp');

      await userEvent.upload(input, webpFile);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('form submission', () => {
    it('shows validation error on submit without a file in current-sprint', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const submitButton = screen.getByRole('button', { name: /upload & analyze/i });

      await userEvent.click(submitButton);

      expect(screen.getByRole('alert')).toHaveTextContent('Please select a file');
    });

    it('shows validation errors on submit without files in regression mode', async () => {
      renderWithState({ workflow: 'regression', analysisMode: 'pixel' });
      const submitButton = screen.getByRole('button', { name: /upload & analyze/i });

      await userEvent.click(submitButton);

      const alerts = screen.getAllByRole('alert');
      expect(alerts.length).toBeGreaterThanOrEqual(2);
    });

    it('shows mode selection error when no mode is chosen in regression', async () => {
      renderWithState({ workflow: 'regression' });
      const baselineInput = screen.getByLabelText('Baseline Image');
      const currentInput = screen.getByLabelText('Current Image');
      const validFile = createMockFile('img.png', 1024, 'image/png');

      await userEvent.upload(baselineInput, validFile);
      await userEvent.upload(currentInput, validFile);

      const submitButton = screen.getByRole('button', { name: /upload & analyze/i });
      await userEvent.click(submitButton);

      expect(screen.getByRole('alert')).toHaveTextContent('Please select a comparison mode');
    });

    it('disables submit button while uploading', () => {
      renderWithState({ workflow: 'current-sprint', analysisStatus: 'uploading' });
      const submitButton = screen.getByRole('button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).toHaveTextContent('Uploading...');
    });
  });

  describe('mode selection', () => {
    it('dispatches SELECT_MODE when a regression mode is chosen', async () => {
      renderWithState({ workflow: 'regression' });
      const pixelRadio = screen.getByLabelText('Pixel-by-Pixel');

      await userEvent.click(pixelRadio);

      expect(pixelRadio).toBeChecked();
    });

    it('reflects the currently selected mode from state', () => {
      renderWithState({ workflow: 'regression', analysisMode: 'hybrid' });
      expect(screen.getByLabelText('Hybrid')).toBeChecked();
    });
  });

  describe('accessibility', () => {
    it('has aria-describedby linking error messages to inputs', async () => {
      renderWithState({ workflow: 'current-sprint' });
      const input = screen.getByLabelText('Screenshot Image');
      const largeFile = createMockFile('large.png', 6 * 1024 * 1024, 'image/png');

      await userEvent.upload(input, largeFile);

      expect(input).toHaveAttribute('aria-describedby', 'current-error');
      expect(screen.getByRole('alert')).toHaveAttribute('id', 'current-error');
    });

    it('has an accessible form label', () => {
      renderWithState({ workflow: 'current-sprint' });
      expect(screen.getByRole('form', { name: 'Image upload form' })).toBeInTheDocument();
    });
  });
});
