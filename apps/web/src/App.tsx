import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { WalletProvider } from './context/WalletContext';
import { StellarLoader } from './components/StellarLoader';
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
      <div className="min-h-screen bg-obsidian flex items-center justify-center bg-radial-glow">
        <StellarLoader label="Validating wallet session…" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return children;
}

function TitleUpdater() {
  const location = useLocation();
  useEffect(() => {
    const path = location.pathname;
    let title = 'EscrowAI — Stellar & Soroban Developer Platform';
    if (path === '/auth') title = 'Connect Wallet — EscrowAI';
    else if (path === '/dashboard') title = 'Dashboard — EscrowAI';
    else if (path.startsWith('/projects/new')) title = 'New Project — EscrowAI';
    else if (path.endsWith('/spec')) title = 'Specification — EscrowAI';
    else if (path.endsWith('/code')) title = 'Code — EscrowAI';
    else if (path.endsWith('/verify')) title = 'Verification — EscrowAI';
    else if (path.startsWith('/projects/')) title = 'Workspace — EscrowAI';
    document.title = title;
  }, [location.pathname]);
  return null;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <WalletProvider>
            <ToastProvider>
              <TitleUpdater />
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
            </ToastProvider>
          </WalletProvider>
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
