import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { WorkflowGuard } from './WorkflowGuard';
import { AppProvider } from '../context/AppContext';
import type { AppState } from '../types';

function renderWithGuard(
  workflow: 'current-sprint' | 'regression',
  path: string,
  menuConfig: AppState['menuConfig']
) {
  const state: AppState = {
    workflow: null,
    analysisMode: null,
    uploadedFiles: [],
    analysisStatus: 'idle',
    results: null,
    error: null,
    menuConfig,
  };

  return render(
    <AppProvider initialState={state}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<div>Main Menu</div>} />
          <Route
            path="/current-sprint"
            element={
              <WorkflowGuard workflow="current-sprint">
                <div>Current Sprint Page</div>
              </WorkflowGuard>
            }
          />
          <Route
            path="/regression"
            element={
              <WorkflowGuard workflow="regression">
                <div>Regression Page</div>
              </WorkflowGuard>
            }
          />
        </Routes>
      </MemoryRouter>
    </AppProvider>
  );
}

describe('WorkflowGuard', () => {
  it('renders children when current-sprint workflow is enabled', () => {
    renderWithGuard('current-sprint', '/current-sprint', {
      currentSprintEnabled: true,
      regressionEnabled: true,
      modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
    });
    expect(screen.getByText('Current Sprint Page')).toBeInTheDocument();
  });

  it('redirects to main menu when current-sprint is disabled', () => {
    renderWithGuard('current-sprint', '/current-sprint', {
      currentSprintEnabled: false,
      regressionEnabled: true,
      modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
    });
    expect(screen.getByText('Main Menu')).toBeInTheDocument();
    expect(screen.queryByText('Current Sprint Page')).not.toBeInTheDocument();
  });

  it('renders children when regression workflow is enabled with at least one mode', () => {
    renderWithGuard('regression', '/regression', {
      currentSprintEnabled: true,
      regressionEnabled: true,
      modes: { pixelEnabled: true, textEnabled: false, hybridEnabled: false },
    });
    expect(screen.getByText('Regression Page')).toBeInTheDocument();
  });

  it('redirects to main menu when regression is disabled', () => {
    renderWithGuard('regression', '/regression', {
      currentSprintEnabled: true,
      regressionEnabled: false,
      modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
    });
    expect(screen.getByText('Main Menu')).toBeInTheDocument();
    expect(screen.queryByText('Regression Page')).not.toBeInTheDocument();
  });

  it('redirects to main menu when regression is enabled but all modes are disabled', () => {
    renderWithGuard('regression', '/regression', {
      currentSprintEnabled: true,
      regressionEnabled: true,
      modes: { pixelEnabled: false, textEnabled: false, hybridEnabled: false },
    });
    expect(screen.getByText('Main Menu')).toBeInTheDocument();
    expect(screen.queryByText('Regression Page')).not.toBeInTheDocument();
  });
});
