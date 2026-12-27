import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import CreateProjectPage from './pages/CreateProjectPage';
import WorkspacePage from './pages/WorkspacePage';
import SpecificationPage from './pages/SpecificationPage';
import CodeWorkspacePage from './pages/CodeWorkspacePage';
import VerificationPage from './pages/VerificationPage';

function ProtectedRoute({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian flex items-center justify-center text-sm text-slate-400">
        Loading session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return children;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
                <Route path="/projects/new" element={<ProtectedRoute><CreateProjectPage /></ProtectedRoute>} />
                <Route path="/projects/:projectId" element={<ProtectedRoute><WorkspacePage /></ProtectedRoute>} />
                <Route path="/projects/:projectId/spec" element={<ProtectedRoute><SpecificationPage /></ProtectedRoute>} />
                <Route path="/projects/:projectId/code" element={<ProtectedRoute><CodeWorkspacePage /></ProtectedRoute>} />
                <Route path="/projects/:projectId/verify" element={<ProtectedRoute><VerificationPage /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
