export type LoadingPhase = 'uploading' | 'analyzing' | 'generating-report';

interface LoadingIndicatorProps {
  phase: LoadingPhase;
}

const PHASE_CONFIG: Record<LoadingPhase, { message: string; icon: string; color: string }> = {
  uploading: { message: 'Uploading image...', icon: 'bi-cloud-upload', color: 'text-primary' },
  analyzing: { message: 'Analyzing screenshot with AI...', icon: 'bi-cpu', color: 'text-success' },
  'generating-report': { message: 'Generating report...', icon: 'bi-file-earmark-richtext', color: 'text-warning' },
};

export function LoadingIndicator({ phase }: LoadingIndicatorProps) {
  const config = PHASE_CONFIG[phase];

  return (
    <div className="card border-0 shadow-sm" role="status" aria-live="polite">
      <div className="card-body p-5 text-center">
        <div className="mb-3">
          <div className={`spinner-border ${config.color}`} style={{ width: '3rem', height: '3rem' }} role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
        <h5 className="mb-2">
          <i className={`bi ${config.icon} me-2 ${config.color}`}></i>
          {config.message}
        </h5>
        <p className="text-muted small mb-0">This may take a few seconds depending on image complexity.</p>
      </div>
    </div>
  );
}
