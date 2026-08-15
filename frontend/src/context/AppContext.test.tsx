import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { appReducer, initialState, AppProvider, useAppContext } from './AppContext';
import type { AppState, UploadedFile, AnalysisResults } from '../types';

describe('appReducer', () => {
  it('returns the initial state for unknown action types', () => {
    const result = appReducer(initialState, { type: 'UNKNOWN' } as never);
    expect(result).toEqual(initialState);
  });

  describe('SELECT_WORKFLOW', () => {
    it('sets workflow and resets other state while preserving menuConfig', () => {
      const stateWithUploads: AppState = {
        ...initialState,
        uploadedFiles: [{ fileId: '1', originalName: 'a.png', size: 100, format: 'image/png' }],
        analysisStatus: 'complete',
        menuConfig: { ...initialState.menuConfig, regressionEnabled: false },
      };

      const result = appReducer(stateWithUploads, {
        type: 'SELECT_WORKFLOW',
        payload: 'current-sprint',
      });

      expect(result.workflow).toBe('current-sprint');
      expect(result.uploadedFiles).toEqual([]);
      expect(result.analysisStatus).toBe('idle');
      expect(result.menuConfig.regressionEnabled).toBe(false);
    });

    it('sets workflow to regression', () => {
      const result = appReducer(initialState, {
        type: 'SELECT_WORKFLOW',
        payload: 'regression',
      });
      expect(result.workflow).toBe('regression');
    });
  });

  describe('SELECT_MODE', () => {
    it('sets the analysis mode', () => {
      const result = appReducer(initialState, {
        type: 'SELECT_MODE',
        payload: 'pixel',
      });
      expect(result.analysisMode).toBe('pixel');
    });
  });

  describe('UPLOAD_START', () => {
    it('sets status to uploading and clears error', () => {
      const stateWithError: AppState = { ...initialState, error: 'prev error' };
      const result = appReducer(stateWithError, { type: 'UPLOAD_START' });
      expect(result.analysisStatus).toBe('uploading');
      expect(result.error).toBeNull();
    });
  });

  describe('UPLOAD_SUCCESS', () => {
    it('adds file to uploadedFiles and sets status to idle', () => {
      const file: UploadedFile = { fileId: 'abc', originalName: 'test.png', size: 2048, format: 'image/png' };
      const result = appReducer(initialState, { type: 'UPLOAD_SUCCESS', payload: file });
      expect(result.uploadedFiles).toHaveLength(1);
      expect(result.uploadedFiles[0]).toEqual(file);
      expect(result.analysisStatus).toBe('idle');
    });

    it('appends to existing files', () => {
      const existingFile: UploadedFile = { fileId: '1', originalName: 'a.png', size: 100, format: 'image/png' };
      const newFile: UploadedFile = { fileId: '2', originalName: 'b.png', size: 200, format: 'image/png' };
      const stateWithFile: AppState = { ...initialState, uploadedFiles: [existingFile] };

      const result = appReducer(stateWithFile, { type: 'UPLOAD_SUCCESS', payload: newFile });
      expect(result.uploadedFiles).toHaveLength(2);
    });
  });

  describe('UPLOAD_ERROR', () => {
    it('sets error and status to error', () => {
      const result = appReducer(initialState, { type: 'UPLOAD_ERROR', payload: 'File too large' });
      expect(result.error).toBe('File too large');
      expect(result.analysisStatus).toBe('error');
    });
  });

  describe('ANALYSIS_START', () => {
    it('sets status to analyzing and clears error', () => {
      const stateWithError: AppState = { ...initialState, error: 'old error' };
      const result = appReducer(stateWithError, { type: 'ANALYSIS_START' });
      expect(result.analysisStatus).toBe('analyzing');
      expect(result.error).toBeNull();
    });
  });

  describe('ANALYSIS_SUCCESS', () => {
    it('sets results, status to complete, and clears error', () => {
      const results: AnalysisResults = {
        findings: [],
        reportId: 'report-1',
      };
      const result = appReducer(initialState, { type: 'ANALYSIS_SUCCESS', payload: results });
      expect(result.results).toEqual(results);
      expect(result.analysisStatus).toBe('complete');
      expect(result.error).toBeNull();
    });
  });

  describe('ANALYSIS_ERROR', () => {
    it('sets error and status to error', () => {
      const result = appReducer(initialState, { type: 'ANALYSIS_ERROR', payload: 'API failure' });
      expect(result.error).toBe('API failure');
      expect(result.analysisStatus).toBe('error');
    });
  });

  describe('RESET', () => {
    it('returns to initial state', () => {
      const modifiedState: AppState = {
        workflow: 'regression',
        analysisMode: 'hybrid',
        uploadedFiles: [{ fileId: '1', originalName: 'a.png', size: 100, format: 'image/png' }],
        analysisStatus: 'complete',
        results: { findings: [], reportId: 'r1' },
        error: null,
        menuConfig: initialState.menuConfig,
      };

      const result = appReducer(modifiedState, { type: 'RESET' });
      expect(result).toEqual(initialState);
    });
  });
});

describe('useAppContext', () => {
  it('provides state and dispatch from AppProvider', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider>{children}</AppProvider>
    );

    const { result } = renderHook(() => useAppContext(), { wrapper });

    expect(result.current.state).toEqual(initialState);
    expect(typeof result.current.dispatch).toBe('function');
  });

  it('throws when used outside AppProvider', () => {
    expect(() => {
      renderHook(() => useAppContext());
    }).toThrow('useAppContext must be used within an AppProvider');
  });

  it('dispatch updates state correctly', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider>{children}</AppProvider>
    );

    const { result } = renderHook(() => useAppContext(), { wrapper });

    act(() => {
      result.current.dispatch({ type: 'SELECT_WORKFLOW', payload: 'current-sprint' });
    });

    expect(result.current.state.workflow).toBe('current-sprint');
  });

  it('supports custom initial state via AppProvider prop', () => {
    const customState: AppState = {
      ...initialState,
      workflow: 'regression',
    };

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AppProvider initialState={customState}>{children}</AppProvider>
    );

    const { result } = renderHook(() => useAppContext(), { wrapper });
    expect(result.current.state.workflow).toBe('regression');
  });
});
