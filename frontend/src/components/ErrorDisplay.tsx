import { useAppContext } from '../context/AppContext';

interface ErrorDisplayProps {
  onRetry: () => void;
}

export function ErrorDisplay({ onRetry }: ErrorDisplayProps) {
  const { state } = useAppContext();

  if (!state.error || state.analysisStatus !== 'error') {
    return null;
  }

  return (
    <div className="alert alert-danger d-flex align-items-center justify-content-between mt-3" role="alert">
      <div className="d-flex align-items-center">
        <i className="bi bi-exclamation-triangle-fill me-2 fs-5"></i>
        <span>{state.error}</span>
      </div>
      <button type="button" className="btn btn-outline-danger btn-sm" onClick={onRetry}>
        <i className="bi bi-arrow-clockwise me-1"></i>Retry
      </button>
    </div>
  );
}
