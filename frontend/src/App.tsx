import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AppShell } from './components/layout/AppShell';
import { LoadingSpinner } from './components/shared/LoadingSpinner';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { OverviewPage } from './pages/OverviewPage';
import { IntentStudioPage } from './pages/IntentStudioPage';
import { DynamicResultsPage } from './pages/DynamicResultsPage';
import { WorkflowHistoryPage } from './pages/WorkflowHistoryPage';
import { DataExplorerPage } from './pages/DataExplorerPage';
import { PermissionsPage } from './pages/PermissionsPage';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { SettingsPage } from './pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

function AppRoutes() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nexus-bg">
        <LoadingSpinner label="Connecting to NEXUS workspace..." />
      </div>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/studio" element={<IntentStudioPage />} />
        <Route path="/results" element={<DynamicResultsPage />} />
        <Route path="/history" element={<WorkflowHistoryPage />} />
        <Route path="/explorer" element={<DataExplorerPage />} />
        <Route path="/permissions" element={<PermissionsPage />} />
        <Route path="/audit" element={<AuditTrailPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <WorkspaceProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </WorkspaceProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
