import type { ScoredFinding, AnalysisResults } from '../types';
import { downloadReport } from '../api/client';

interface ResultsProps {
  results: AnalysisResults;
}

const SEVERITY_CONFIG: Record<number, { label: string; bg: string; text: string }> = {
  5: { label: 'Critical', bg: 'bg-danger', text: 'text-white' },
  4: { label: 'High', bg: 'bg-warning', text: 'text-dark' },
  3: { label: 'Medium', bg: 'bg-info', text: 'text-dark' },
  2: { label: 'Low', bg: 'bg-primary', text: 'text-white' },
  1: { label: 'Info', bg: 'bg-secondary', text: 'text-white' },
};

const SEVERITY_LABELS: Record<number, string> = {
  5: 'Critical', 4: 'High', 3: 'Medium', 2: 'Low', 1: 'Info',
};

function groupBySeverity(findings: ScoredFinding[]): Map<number, ScoredFinding[]> {
  const groups = new Map<number, ScoredFinding[]>();
  for (let score = 5; score >= 1; score--) groups.set(score, []);
  for (const f of findings) groups.get(f.severityScore)?.push(f);
  return groups;
}

export function Results({ results }: ResultsProps) {
  const { findings, reportId, images } = results;
  const grouped = groupBySeverity(findings);
  const totalFindings = findings.length;

  async function handleDownload() {
    try {
      await downloadReport(reportId);
    } catch {
      alert('Failed to download report. Please try again.');
    }
  }

  const severityCounts: { score: number; label: string; count: number }[] = [];
  for (let score = 5; score >= 1; score--) {
    const count = grouped.get(score)?.length ?? 0;
    if (count > 0) severityCounts.push({ score, label: SEVERITY_LABELS[score], count });
  }

  return (
    <div className="card border-0 shadow-sm mt-3">
      <div className="card-header bg-white d-flex align-items-center justify-content-between py-3">
        <h5 className="mb-0">
          <i className="bi bi-clipboard-check me-2 text-success"></i>
          Analysis Results
        </h5>
        {reportId && (
          <button type="button" className="btn btn-success btn-sm" onClick={handleDownload}>
            <i className="bi bi-download me-1"></i>Download Report
          </button>
        )}
      </div>
      <div className="card-body">
        {/* Summary */}
        <div className="alert alert-light border mb-4">
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
            <span><strong>{totalFindings}</strong> finding{totalFindings !== 1 ? 's' : ''} detected</span>
            <div className="d-flex gap-2 flex-wrap">
              {severityCounts.map(({ score, label, count }) => {
                const cfg = SEVERITY_CONFIG[score];
                return (
                  <span key={score} className={`badge ${cfg.bg} ${cfg.text}`}>
                    {label}: {count}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Side-by-side Image Comparison */}
        {images && (images.baseline || images.current || images.diff) && (
          <div className="mb-4">
            <h6 className="fw-semibold mb-3">
              <i className="bi bi-images me-2 text-primary"></i>Image Comparison
            </h6>
            <div className="row g-3">
              {images.baseline && (
                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-header bg-light py-2 text-center">
                      <small className="fw-semibold text-muted">Baseline</small>
                    </div>
                    <div className="card-body p-2 text-center">
                      <img
                        src={`data:image/png;base64,${images.baseline}`}
                        alt="Baseline screenshot"
                        className="img-fluid rounded border"
                        style={{ maxHeight: '300px', objectFit: 'contain' }}
                      />
                    </div>
                  </div>
                </div>
              )}
              {images.current && (
                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-header bg-light py-2 text-center">
                      <small className="fw-semibold text-muted">Current</small>
                    </div>
                    <div className="card-body p-2 text-center">
                      <img
                        src={`data:image/png;base64,${images.current}`}
                        alt="Current screenshot"
                        className="img-fluid rounded border"
                        style={{ maxHeight: '300px', objectFit: 'contain' }}
                      />
                    </div>
                  </div>
                </div>
              )}
              {images.diff && (
                <div className="col-md-4">
                  <div className="card h-100 border-danger">
                    <div className="card-header bg-danger bg-opacity-10 py-2 text-center">
                      <small className="fw-semibold text-danger">Diff</small>
                    </div>
                    <div className="card-body p-2 text-center">
                      <img
                        src={`data:image/png;base64,${images.diff}`}
                        alt="Difference visualization"
                        className="img-fluid rounded border"
                        style={{ maxHeight: '300px', objectFit: 'contain' }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Findings List */}
        {totalFindings === 0 ? (
          <div className="text-center py-4">
            <i className="bi bi-check-circle-fill text-success" style={{ fontSize: '3rem' }}></i>
            <p className="mt-2 text-muted">No issues detected. Your screenshot looks great!</p>
          </div>
        ) : (
          <div className="list-group list-group-flush">
            {Array.from(grouped.entries()).map(([score, items]) => {
              if (items.length === 0) return null;
              const cfg = SEVERITY_CONFIG[score];
              return items.map((finding, idx) => (
                <div key={`${score}-${idx}`} className="list-group-item px-0 py-3">
                  <div className="d-flex align-items-start">
                    <span className={`badge ${cfg.bg} ${cfg.text} me-3 mt-1`} style={{ minWidth: '70px' }}>
                      {cfg.label}
                    </span>
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center mb-1">
                        <span className="badge bg-light text-dark border me-2">{finding.category}</span>
                      </div>
                      <p className="mb-1 fw-medium">{finding.description}</p>
                      <small className="text-muted">
                        <i className="bi bi-geo-alt me-1"></i>{finding.location}
                      </small>
                    </div>
                  </div>
                </div>
              ));
            })}
          </div>
        )}
      </div>
    </div>
  );
}
