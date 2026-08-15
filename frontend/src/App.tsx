import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { AppProvider, useAppContext } from './context/AppContext';
import { Menu } from './components/Menu';
import { WorkflowGuard } from './components/WorkflowGuard';
import { UploadForm } from './components/UploadForm';
import { Results } from './components/Results';
import { LoadingIndicator } from './components/LoadingIndicator';
import { ErrorDisplay } from './components/ErrorDisplay';
import { useEffect, useState } from 'react';

function WorkflowPage({ workflow }: { workflow: 'current-sprint' | 'regression' }) {
  const { state, dispatch } = useAppContext();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  // Ensure workflow is set in state when page loads
  useEffect(() => {
    dispatch({ type: 'SELECT_WORKFLOW', payload: workflow });
    // Small delay to ensure state is propagated before showing UI
    const timer = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(timer);
  }, [workflow, dispatch]);

  function handleRetry() {
    dispatch({ type: 'SELECT_WORKFLOW', payload: workflow });
  }

  function handleNewAnalysis() {
    dispatch({ type: 'SELECT_WORKFLOW', payload: workflow });
  }

  const isLoading = state.analysisStatus === 'uploading' || state.analysisStatus === 'analyzing' || state.analysisStatus === 'generating-report';
  const loadingPhase = state.analysisStatus === 'uploading' ? 'uploading' as const :
    state.analysisStatus === 'analyzing' ? 'analyzing' as const : 'generating-report' as const;

  const showForm = ready && (state.analysisStatus === 'idle' || state.analysisStatus === 'error');

  return (
    <div className="min-vh-100 bg-light py-4">
      <div className="container" style={{ maxWidth: '800px' }}>
        <nav aria-label="breadcrumb" className="mb-4">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              <a href="#" onClick={(e) => { e.preventDefault(); navigate('/'); }} className="text-decoration-none">
                <i className="bi bi-house-door me-1"></i>Home
              </a>
            </li>
            <li className="breadcrumb-item active" aria-current="page">
              {workflow === 'current-sprint' ? 'Current Sprint' : 'Regression'}
            </li>
          </ol>
        </nav>

        <div className="mb-4">
          <h2 className="fw-bold">
            <i className={`bi ${workflow === 'current-sprint' ? 'bi-lightning-charge text-primary' : 'bi-arrow-left-right text-success'} me-2`}></i>
            {workflow === 'current-sprint' ? 'Current Sprint Analysis' : 'Regression Comparison'}
          </h2>
          <p className="text-muted">
            {workflow === 'current-sprint'
              ? 'Upload a screenshot to analyze against the visual quality checklist powered by AI.'
              : 'Upload baseline and current screenshots to detect visual differences.'}
          </p>
        </div>

        {/* Upload form - always mounted when not complete, hidden during loading */}
        {showForm && <UploadForm />}

        {/* Loading indicator */}
        {isLoading && <LoadingIndicator phase={loadingPhase} />}

        {/* Error display */}
        <ErrorDisplay onRetry={handleRetry} />

        {/* Results */}
        {state.analysisStatus === 'complete' && state.results && (
          <>
            <Results results={state.results} />
            <div className="text-center mt-4">
              <button className="btn btn-outline-primary" onClick={handleNewAnalysis}>
                <i className="bi bi-plus-circle me-2"></i>Start New Analysis
              </button>
            </div>
          </>
        )}

        {/* Loading state before ready */}
        {!ready && (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Menu />} />
          <Route
            path="/current-sprint"
            element={
              <WorkflowGuard workflow="current-sprint">
                <WorkflowPage workflow="current-sprint" />
              </WorkflowGuard>
            }
          />
          <Route
            path="/regression"
            element={
              <WorkflowGuard workflow="regression">
                <WorkflowPage workflow="regression" />
              </WorkflowGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
