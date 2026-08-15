import { Navigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import type { ReactNode } from 'react';

/**
 * Route guard that redirects to the main menu if a workflow is disabled.
 *
 * Requirements: 2.8
 */
interface WorkflowGuardProps {
  workflow: 'current-sprint' | 'regression';
  children: ReactNode;
}

export function WorkflowGuard({ workflow, children }: WorkflowGuardProps) {
  const { state } = useAppContext();
  const { menuConfig } = state;

  const regressionEffectivelyEnabled =
    menuConfig.regressionEnabled &&
    (menuConfig.modes.pixelEnabled ||
      menuConfig.modes.textEnabled ||
      menuConfig.modes.hybridEnabled);

  const isEnabled =
    workflow === 'current-sprint'
      ? menuConfig.currentSprintEnabled
      : regressionEffectivelyEnabled;

  if (!isEnabled) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export default WorkflowGuard;
