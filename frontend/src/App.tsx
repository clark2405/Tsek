import React, { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AmbientBackground, type AmbientVariant } from './components/AmbientBackground';
import { StartupScreen } from './components/StartupScreen';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './lib/auth';
import { StoreProvider } from './lib/storage';
import { AppShell } from './screens/AppShell';
import { ClassListsPage } from './screens/ClassListsPage';
import { ClassRecordPage } from './screens/ClassRecordPage';
import { LandingPage } from './screens/LandingPage';
import { PrivacyPage, TermsPage } from './screens/LegalPages';
import { AuthCallbackPage, LoginPage } from './screens/LoginPage';
import { NotFoundPage } from './screens/NotFoundPage';
import { OnboardingPage } from './screens/OnboardingPage';

function getRouteVariant(pathname: string): AmbientVariant {
  if (pathname === '/' || pathname === '') return 'landing';
  if (pathname.startsWith('/login') || pathname.startsWith('/auth')) return 'auth';
  if (pathname.startsWith('/welcome')) return 'onboarding';
  if (pathname.startsWith('/app/exam/')) return 'exam';
  return 'home';
}

function getRouteTitle(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Tsek — Exam Checker for Teachers';
  if (pathname.startsWith('/login') || pathname.startsWith('/auth')) return 'Sign in — Tsek';
  if (pathname.startsWith('/welcome')) return 'Welcome — Tsek';
  if (pathname === '/privacy') return 'Privacy Policy — Tsek';
  if (pathname === '/terms') return 'Terms of Use — Tsek';
  if (pathname.startsWith('/app/record')) return 'Class record — Tsek';
  if (pathname.startsWith('/app/classes')) return 'Class lists — Tsek';
  if (pathname.startsWith('/app')) return 'Your Exams — Tsek';
  return 'Page not found — Tsek';
}

function SessionGate({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') {
    return <StartupScreen />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = getRouteTitle(pathname);
    }
  }, [pathname]);

  return (
    <>
      <AmbientBackground variant={getRouteVariant(pathname)} />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        <Route
          path="/login"
          element={
            <SessionGate>
              <LoginPage />
            </SessionGate>
          }
        />
        <Route
          path="/auth/callback"
          element={
            <SessionGate>
              <AuthCallbackPage />
            </SessionGate>
          }
        />
        <Route
          path="/welcome"
          element={
            <SessionGate>
              <OnboardingPage />
            </SessionGate>
          }
        />
        <Route
          path="/app"
          element={
            <SessionGate>
              <AppShell />
            </SessionGate>
          }
        />
        <Route
          path="/app/classes"
          element={
            <SessionGate>
              <ClassListsPage />
            </SessionGate>
          }
        />
        <Route
          path="/app/record"
          element={
            <SessionGate>
              <ClassRecordPage />
            </SessionGate>
          }
        />
        <Route
          path="/app/exam/:examId"
          element={
            <SessionGate>
              <AppShell />
            </SessionGate>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <StoreProvider>
        <ToastProvider>{children}</ToastProvider>
      </StoreProvider>
    </AuthProvider>
  );
}

export function App() {
  return (
    <AppProviders>
      <AppRoutes />
    </AppProviders>
  );
}
