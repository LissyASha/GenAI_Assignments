import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import type { MenuConfig } from '../types';

/**
 * Main menu component with Bootstrap styling.
 * Requirements: 2.1, 2.6, 2.8, 11.3
 */
export function Menu() {
  const { state, dispatch } = useAppContext();
  const navigate = useNavigate();
  const { menuConfig } = state;

  useEffect(() => {
    async function fetchMenuConfig() {
      try {
        const response = await fetch('/api/v1/config/menu');
        const json = await response.json();
        if (json.success) {
          const { menu, mode } = json.data;
          const config: MenuConfig = {
            currentSprintEnabled: menu.currentSprintEnabled,
            regressionEnabled: menu.regressionEnabled,
            modes: {
              pixelEnabled: mode.pixelEnabled,
              textEnabled: mode.textEnabled,
              hybridEnabled: mode.hybridEnabled,
            },
          };
          dispatch({ type: 'SET_MENU_CONFIG', payload: config });
        }
      } catch {
        // Keep defaults if fetch fails
      }
    }
    fetchMenuConfig();
  }, [dispatch]);

  const regressionEffectivelyEnabled =
    menuConfig.regressionEnabled &&
    (menuConfig.modes.pixelEnabled || menuConfig.modes.textEnabled || menuConfig.modes.hybridEnabled);

  const handleWorkflowClick = (workflow: 'current-sprint' | 'regression') => {
    const isEnabled = workflow === 'current-sprint'
      ? menuConfig.currentSprintEnabled
      : regressionEffectivelyEnabled;
    if (!isEnabled) return;
    dispatch({ type: 'SELECT_WORKFLOW', payload: workflow });
    navigate(`/${workflow}`);
  };

  return (
    <div className="min-vh-100 bg-light d-flex align-items-center justify-content-center">
      <div className="container" style={{ maxWidth: '900px' }}>
        <div className="text-center mb-5">
          <div className="mb-3">
            <i className="bi bi-eye-fill text-primary" style={{ fontSize: '3rem' }}></i>
          </div>
          <h1 className="display-5 fw-bold text-dark">Visual QA Automation</h1>
          <p className="lead text-muted">
            Analyze screenshots for visual quality issues and regression differences.
          </p>
        </div>

        <div className="row g-4 justify-content-center">
          {/* Current Sprint Card */}
          <div className="col-md-6">
            <div
              className={`card h-100 border-0 shadow-sm ${menuConfig.currentSprintEnabled ? 'cursor-pointer card-hover' : 'opacity-50'}`}
              onClick={() => handleWorkflowClick('current-sprint')}
              role="button"
              tabIndex={menuConfig.currentSprintEnabled ? 0 : -1}
              aria-disabled={!menuConfig.currentSprintEnabled}
              style={{ cursor: menuConfig.currentSprintEnabled ? 'pointer' : 'not-allowed', transition: 'transform 0.2s, box-shadow 0.2s' }}
              onMouseEnter={(e) => menuConfig.currentSprintEnabled && (e.currentTarget.style.transform = 'translateY(-4px)')}
              onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
            >
              <div className="card-body p-4 text-center">
                <div className="bg-primary bg-opacity-10 rounded-circle d-inline-flex align-items-center justify-content-center mb-3" style={{ width: '64px', height: '64px' }}>
                  <i className="bi bi-image text-primary" style={{ fontSize: '1.5rem' }}></i>
                </div>
                <h3 className="card-title h5 fw-semibold">Current Sprint</h3>
                <p className="card-text text-muted small">
                  Evaluate new feature screenshots against a 6-item visual quality checklist using AI vision analysis.
                </p>
                {!menuConfig.currentSprintEnabled && (
                  <span className="badge bg-secondary">Disabled</span>
                )}
              </div>
            </div>
          </div>

          {/* Regression Card */}
          <div className="col-md-6">
            <div
              className={`card h-100 border-0 shadow-sm ${regressionEffectivelyEnabled ? 'cursor-pointer' : 'opacity-50'}`}
              onClick={() => handleWorkflowClick('regression')}
              role="button"
              tabIndex={regressionEffectivelyEnabled ? 0 : -1}
              aria-disabled={!regressionEffectivelyEnabled}
              style={{ cursor: regressionEffectivelyEnabled ? 'pointer' : 'not-allowed', transition: 'transform 0.2s, box-shadow 0.2s' }}
              onMouseEnter={(e) => regressionEffectivelyEnabled && (e.currentTarget.style.transform = 'translateY(-4px)')}
              onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
            >
              <div className="card-body p-4 text-center">
                <div className="bg-success bg-opacity-10 rounded-circle d-inline-flex align-items-center justify-content-center mb-3" style={{ width: '64px', height: '64px' }}>
                  <i className="bi bi-layers text-success" style={{ fontSize: '1.5rem' }}></i>
                </div>
                <h3 className="card-title h5 fw-semibold">Regression</h3>
                <p className="card-text text-muted small">
                  Compare baseline and current screenshots using pixel diff, text extraction, or hybrid analysis.
                </p>
                {!regressionEffectivelyEnabled && (
                  <span className="badge bg-secondary">Disabled</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="text-center mt-4">
          <small className="text-muted">
            <i className="bi bi-info-circle me-1"></i>
            Powered by Jina Vision &amp; Groq AI
          </small>
        </div>
      </div>
    </div>
  );
}

export default Menu;
