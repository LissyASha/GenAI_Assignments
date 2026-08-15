import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Menu } from './Menu';
import { AppProvider } from '../context/AppContext';
import type { AppState } from '../types';

// Mock navigation
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderMenu(initialState?: Partial<AppState>) {
  const state: AppState = {
    workflow: null,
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
    ...initialState,
  };

  return render(
    <AppProvider initialState={state}>
      <MemoryRouter>
        <Menu />
      </MemoryRouter>
    </AppProvider>
  );
}

describe('Menu', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: () => Promise.resolve({
        success: true,
        data: {
          menu: { currentSprintEnabled: true, regressionEnabled: true },
          mode: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
        },
      }),
    }));
  });

  it('renders both workflow options', () => {
    renderMenu();
    expect(screen.getByText('Current Sprint')).toBeInTheDocument();
    expect(screen.getByText('Regression')).toBeInTheDocument();
  });

  it('fetches menu config on mount', async () => {
    renderMenu();
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/api/v1/config/menu');
    });
  });

  it('navigates to /current-sprint when enabled and clicked', async () => {
    renderMenu();
    const user = userEvent.setup();
    const currentSprintBtn = screen.getByRole('button', { name: /current sprint/i });
    await user.click(currentSprintBtn);
    expect(mockNavigate).toHaveBeenCalledWith('/current-sprint');
  });

  it('navigates to /regression when enabled and clicked', async () => {
    renderMenu();
    const user = userEvent.setup();
    const regressionBtn = screen.getByRole('button', { name: /regression/i });
    await user.click(regressionBtn);
    expect(mockNavigate).toHaveBeenCalledWith('/regression');
  });

  it('disables current sprint button when currentSprintEnabled is false', () => {
    renderMenu({
      menuConfig: {
        currentSprintEnabled: false,
        regressionEnabled: true,
        modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
      },
    });
    const btn = screen.getByRole('button', { name: /current sprint/i });
    expect(btn).toBeDisabled();
  });

  it('disables regression button when regressionEnabled is false', () => {
    renderMenu({
      menuConfig: {
        currentSprintEnabled: true,
        regressionEnabled: false,
        modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
      },
    });
    const btn = screen.getByRole('button', { name: /regression/i });
    expect(btn).toBeDisabled();
  });

  it('disables regression when all mode toggles are false', () => {
    renderMenu({
      menuConfig: {
        currentSprintEnabled: true,
        regressionEnabled: true,
        modes: { pixelEnabled: false, textEnabled: false, hybridEnabled: false },
      },
    });
    const btn = screen.getByRole('button', { name: /regression/i });
    expect(btn).toBeDisabled();
  });

  it('does not navigate when disabled workflow is clicked', async () => {
    // Mock fetch to also return disabled config
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: () => Promise.resolve({
        success: true,
        data: {
          menu: { currentSprintEnabled: false, regressionEnabled: true },
          mode: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
        },
      }),
    }));

    renderMenu({
      menuConfig: {
        currentSprintEnabled: false,
        regressionEnabled: true,
        modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
      },
    });
    const user = userEvent.setup();

    // Wait for fetch to complete so state stays disabled
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/api/v1/config/menu');
    });

    const btn = screen.getByRole('button', { name: /current sprint/i });
    expect(btn).toBeDisabled();
    await user.click(btn);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows Disabled badge on disabled workflows', () => {
    renderMenu({
      menuConfig: {
        currentSprintEnabled: false,
        regressionEnabled: false,
        modes: { pixelEnabled: true, textEnabled: true, hybridEnabled: true },
      },
    });
    const badges = screen.getAllByText('Disabled');
    expect(badges).toHaveLength(2);
  });
});
