import React from 'react';
import ReactDOM from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import App from './App';
import RootBoundary from './components/RootBoundary';
import PerMember from './components/PerMember';
import './index.css';
import { startErrorReports } from './utils/errorReport.js';
import { requestOrg } from './utils/storage.js';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!PUBLISHABLE_KEY) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY environment variable');
}

// The error tracker (state §0.450, guide §18b262): off, nothing sent, until the site has VITE_SENTRY_DSN at its build.
startErrorReports({ dsn: import.meta.env.VITE_SENTRY_DSN, release: import.meta.env.VITE_RELEASE, orgOf: requestOrg });

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {/* A crash nothing else catches shows a page and a Reload, not a blank one (state §0.184). */}
    <RootBoundary>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <PerMember>
          <App />
        </PerMember>
      </ClerkProvider>
    </RootBoundary>
  </React.StrictMode>
);
