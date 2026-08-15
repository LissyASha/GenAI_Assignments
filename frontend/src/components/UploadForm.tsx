import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useAppContext } from '../context/AppContext';
import { uploadFile, analyzeNewFeature, analyzeRegression } from '../api/client';
import type { AnalysisMode } from '../types';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

interface FileValidationError {
  field: string;
  message: string;
}

function validateFile(file: File | null, fieldName: string): FileValidationError | null {
  if (!file) return { field: fieldName, message: 'Please select a file.' };
  if (file.size > MAX_FILE_SIZE) {
    return { field: fieldName, message: `File "${file.name}" exceeds the 5 MB size limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).` };
  }
  const extension = '.' + file.name.split('.').pop()?.toLowerCase();
  if (!ACCEPTED_MIME_TYPES.includes(file.type) && !ACCEPTED_EXTENSIONS.includes(extension)) {
    return { field: fieldName, message: `File "${file.name}" has an unsupported format. Accepted: PNG, JPG, JPEG, WebP.` };
  }
  return null;
}

const REGRESSION_MODES: { value: AnalysisMode; label: string; icon: string; configKey: 'pixelEnabled' | 'textEnabled' | 'hybridEnabled' }[] = [
  { value: 'pixel', label: 'Pixel-by-Pixel', icon: 'bi-grid-3x3', configKey: 'pixelEnabled' },
  { value: 'text-diff', label: 'Text-Extraction Diff', icon: 'bi-file-text', configKey: 'textEnabled' },
  { value: 'hybrid', label: 'Hybrid', icon: 'bi-intersect', configKey: 'hybridEnabled' },
];

export function UploadForm() {
  const { state, dispatch } = useAppContext();
  const [errors, setErrors] = useState<FileValidationError[]>([]);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [baselineFile, setBaselineFile] = useState<File | null>(null);
  const [regressionCurrentFile, setRegressionCurrentFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isCurrentSprint = state.workflow === 'current-sprint';
  const isRegression = state.workflow === 'regression';
  const enabledModes = REGRESSION_MODES.filter((m) => state.menuConfig.modes[m.configKey]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>, setter: (f: File | null) => void, fieldName: string) {
    const file = e.target.files?.[0] ?? null;
    setter(file);
    setErrors((prev) => prev.filter((err) => err.field !== fieldName));
    if (file) {
      const error = validateFile(file, fieldName);
      if (error) setErrors((prev) => [...prev, error]);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const validationErrors: FileValidationError[] = [];

    if (isCurrentSprint) {
      const error = validateFile(currentFile, 'current');
      if (error) validationErrors.push(error);
    }
    if (isRegression) {
      const be = validateFile(baselineFile, 'baseline');
      if (be) validationErrors.push(be);
      const ce = validateFile(regressionCurrentFile, 'regressionCurrent');
      if (ce) validationErrors.push(ce);
      if (!state.analysisMode) validationErrors.push({ field: 'mode', message: 'Please select a comparison mode.' });
    }

    if (validationErrors.length > 0) { setErrors(validationErrors); return; }

    // Start the full upload + analysis flow
    setIsSubmitting(true);
    dispatch({ type: 'UPLOAD_START' });

    try {
      if (isCurrentSprint && currentFile) {
        // Upload the file
        const uploadResult = await uploadFile(currentFile);
        dispatch({ type: 'UPLOAD_SUCCESS', payload: { fileId: uploadResult.fileId, originalName: uploadResult.originalName, size: uploadResult.size, format: uploadResult.format } });

        // Analyze
        dispatch({ type: 'ANALYSIS_START' });
        const analysisResult = await analyzeNewFeature(uploadResult.fileId);
        dispatch({ type: 'ANALYSIS_SUCCESS', payload: { findings: analysisResult.findings, reportId: analysisResult.reportId ?? '' } });

      } else if (isRegression && baselineFile && regressionCurrentFile && state.analysisMode) {
        // Upload baseline
        const baselineUpload = await uploadFile(baselineFile);
        dispatch({ type: 'UPLOAD_SUCCESS', payload: { fileId: baselineUpload.fileId, originalName: baselineUpload.originalName, size: baselineUpload.size, format: baselineUpload.format } });

        // Upload current
        const currentUpload = await uploadFile(regressionCurrentFile);

        // Analyze
        dispatch({ type: 'ANALYSIS_START' });
        const analysisResult = await analyzeRegression(baselineUpload.fileId, currentUpload.fileId, state.analysisMode);
        dispatch({ type: 'ANALYSIS_SUCCESS', payload: { findings: analysisResult.findings, reportId: analysisResult.reportId ?? '', images: analysisResult.images } });
      }
    } catch (error: unknown) {
      let message: string;
      if (error instanceof Error) {
        message = error.message;
      } else if (error && typeof error === 'object' && 'message' in error) {
        message = String((error as { message: unknown }).message);
      } else if (typeof error === 'string') {
        message = error;
      } else {
        message = 'An unexpected error occurred. Please try again.';
      }
      dispatch({ type: 'ANALYSIS_ERROR', payload: message });
    } finally {
      setIsSubmitting(false);
    }
  }

  function getError(field: string) { return errors.find((e) => e.field === field)?.message; }

  if (!state.workflow) return null;

  return (
    <form onSubmit={handleSubmit} aria-label="Image upload form" noValidate>
      <div className="card border-0 shadow-sm">
        <div className="card-body p-4">
          {isCurrentSprint && (
            <div className="mb-4">
              <label htmlFor="current-image" className="form-label fw-semibold">
                <i className="bi bi-upload me-2 text-primary"></i>Screenshot Image
              </label>
              <input
                id="current-image"
                type="file"
                accept={ACCEPTED_EXTENSIONS.join(',')}
                onChange={(e) => handleFileChange(e, setCurrentFile, 'current')}
                className={`form-control form-control-lg ${getError('current') ? 'is-invalid' : currentFile ? 'is-valid' : ''}`}
                aria-describedby={getError('current') ? 'current-error' : undefined}
                disabled={isSubmitting}
              />
              {getError('current') && <div id="current-error" className="invalid-feedback">{getError('current')}</div>}
              {currentFile && !getError('current') && (
                <div className="valid-feedback">
                  {currentFile.name} ({(currentFile.size / 1024).toFixed(0)} KB)
                </div>
              )}
              <div className="form-text">Accepted formats: PNG, JPG, JPEG, WebP. Max size: 5 MB.</div>
            </div>
          )}

          {isRegression && (
            <>
              <div className="row g-3 mb-4">
                <div className="col-md-6">
                  <label htmlFor="baseline-image" className="form-label fw-semibold">
                    <i className="bi bi-image me-2 text-secondary"></i>Baseline Image
                  </label>
                  <input
                    id="baseline-image"
                    type="file"
                    accept={ACCEPTED_EXTENSIONS.join(',')}
                    onChange={(e) => handleFileChange(e, setBaselineFile, 'baseline')}
                    className={`form-control ${getError('baseline') ? 'is-invalid' : baselineFile ? 'is-valid' : ''}`}
                    disabled={isSubmitting}
                  />
                  {getError('baseline') && <div id="baseline-error" className="invalid-feedback">{getError('baseline')}</div>}
                  {baselineFile && !getError('baseline') && <div className="valid-feedback">{baselineFile.name}</div>}
                </div>
                <div className="col-md-6">
                  <label htmlFor="regression-current-image" className="form-label fw-semibold">
                    <i className="bi bi-image-fill me-2 text-primary"></i>Current Image
                  </label>
                  <input
                    id="regression-current-image"
                    type="file"
                    accept={ACCEPTED_EXTENSIONS.join(',')}
                    onChange={(e) => handleFileChange(e, setRegressionCurrentFile, 'regressionCurrent')}
                    className={`form-control ${getError('regressionCurrent') ? 'is-invalid' : regressionCurrentFile ? 'is-valid' : ''}`}
                    disabled={isSubmitting}
                  />
                  {getError('regressionCurrent') && <div id="regression-current-error" className="invalid-feedback">{getError('regressionCurrent')}</div>}
                  {regressionCurrentFile && !getError('regressionCurrent') && <div className="valid-feedback">{regressionCurrentFile.name}</div>}
                </div>
              </div>
              <div className="form-text mb-3">Accepted formats: PNG, JPG, JPEG, WebP. Max size: 5 MB each.</div>

              <div className="mb-4">
                <label className="form-label fw-semibold d-block">
                  <i className="bi bi-sliders me-2 text-success"></i>Comparison Mode
                </label>
                <div className="btn-group w-100" role="group" aria-label="Comparison mode selection">
                  {enabledModes.map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      className={`btn ${state.analysisMode === mode.value ? 'btn-primary' : 'btn-outline-primary'}`}
                      onClick={() => dispatch({ type: 'SELECT_MODE', payload: mode.value })}
                      disabled={isSubmitting}
                    >
                      <i className={`bi ${mode.icon} me-1`}></i>
                      {mode.label}
                    </button>
                  ))}
                </div>
                {getError('mode') && <div className="text-danger small mt-2"><i className="bi bi-exclamation-circle me-1"></i>{getError('mode')}</div>}
              </div>
            </>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg w-100"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                Processing...
              </>
            ) : (
              <>
                <i className="bi bi-cloud-upload me-2"></i>
                Upload &amp; Analyze
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
