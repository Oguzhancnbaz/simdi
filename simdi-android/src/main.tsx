import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { QuickAddWindow } from './ui/components/QuickAddWindow';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {window.location.hash === '#hizli' ? <QuickAddWindow /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);
