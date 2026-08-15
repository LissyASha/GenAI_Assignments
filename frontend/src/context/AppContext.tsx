import { createContext, useContext, useReducer, type ReactNode } from 'react';
import type { AppState, AppAction, MenuConfig } from '../types';

/**
 * Global state management using React Context + useReducer.
 *
 * Requirements: 11.2
 */

const defaultMenuConfig: MenuConfig = {
  currentSprintEnabled: true,
  regressionEnabled: true,
  modes: {
    pixelEnabled: true,
    textEnabled: true,
    hybridEnabled: true,
  },
};

export const initialState: AppState = {
  workflow: null,
  analysisMode: null,
  uploadedFiles: [],
  analysisStatus: 'idle',
  results: null,
  error: null,
  menuConfig: defaultMenuConfig,
};

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SELECT_WORKFLOW':
      return {
        ...initialState,
        workflow: action.payload,
        menuConfig: state.menuConfig,
      };

    case 'SELECT_MODE':
      return {
        ...state,
        analysisMode: action.payload,
      };

    case 'UPLOAD_START':
      return {
        ...state,
        analysisStatus: 'uploading',
        error: null,
      };

    case 'UPLOAD_SUCCESS':
      return {
        ...state,
        uploadedFiles: [...state.uploadedFiles, action.payload],
        analysisStatus: 'idle',
      };

    case 'UPLOAD_ERROR':
      return {
        ...state,
        analysisStatus: 'error',
        error: action.payload,
      };

    case 'ANALYSIS_START':
      return {
        ...state,
        analysisStatus: 'analyzing',
        error: null,
      };

    case 'ANALYSIS_SUCCESS':
      return {
        ...state,
        analysisStatus: 'complete',
        results: action.payload,
        error: null,
      };

    case 'ANALYSIS_ERROR':
      return {
        ...state,
        analysisStatus: 'error',
        error: action.payload,
      };

    case 'SET_MENU_CONFIG':
      return {
        ...state,
        menuConfig: action.payload,
      };

    case 'RESET':
      return initialState;

    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

interface AppProviderProps {
  children: ReactNode;
  initialState?: AppState;
}

export function AppProvider({ children, initialState: customInitialState }: AppProviderProps) {
  const [state, dispatch] = useReducer(appReducer, customInitialState ?? initialState);

  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
}
