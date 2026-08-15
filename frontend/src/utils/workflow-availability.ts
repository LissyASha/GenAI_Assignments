import type { MenuConfig } from '../types';

/**
 * Determines which workflows are available based on menu configuration toggles.
 *
 * Rules:
 * - Current Sprint is available if and only if currentSprintEnabled is true.
 * - Regression is available if and only if regressionEnabled is true AND at least one
 *   sub-mode (pixel, text, hybrid) is enabled.
 *
 * Requirements: 2.4, 2.5, 2.7
 */
export interface WorkflowAvailability {
  currentSprintAvailable: boolean;
  regressionAvailable: boolean;
}

export function getWorkflowAvailability(config: MenuConfig): WorkflowAvailability {
  const currentSprintAvailable = config.currentSprintEnabled;

  const hasAtLeastOneMode =
    config.modes.pixelEnabled ||
    config.modes.textEnabled ||
    config.modes.hybridEnabled;

  const regressionAvailable = config.regressionEnabled && hasAtLeastOneMode;

  return {
    currentSprintAvailable,
    regressionAvailable,
  };
}
