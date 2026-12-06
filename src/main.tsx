import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';

// Load display/mono Google Fonts asynchronously after initial render so FCP/LCP are never blocked
const FONT_STYLESHEET_URL =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

if (typeof document !== 'undefined' && !document.getElementById('meridian-fonts')) {
  const link = document.createElement('link');
  link.id = 'meridian-fonts';
  link.rel = 'stylesheet';
  link.href = FONT_STYLESHEET_URL;
  document.head.appendChild(link);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
