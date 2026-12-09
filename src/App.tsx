import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppRoute, Navbar } from './components/Navbar';
import { LandingView } from './components/LandingView';
import { AuthView } from './components/AuthView';
import { VerifyEmailGate } from './components/VerifyEmailGate';
import { InterviewView } from './components/InterviewView';
import { PreferencesView } from './components/PreferencesView';
import { MatchView } from './components/MatchView';
import { CommunityView } from './components/CommunityView';
import { SessionSecurityView } from './components/SessionSecurityView';
import { AdminOpsView } from './components/AdminOpsView';

function ResonanceShell() {
  const { firebaseUser, emailVerified, isAdmin, loading } = useAuth();
  const [route, setRoute] = useState<AppRoute>('landing');

  useEffect(() => {
    if (loading) return;
    if (firebaseUser && emailVerified) {
      if (route === 'landing' || route === 'auth') {
        setRoute('interview');
      }
    } else if (!firebaseUser) {
      if (
        route === 'interview' ||
        route === 'preferences' ||
        route === 'match' ||
        route === 'community' ||
        route === 'security' ||
        route === 'admin'
      ) {
        setRoute('auth');
      }
    }
  }, [firebaseUser, emailVerified, loading, route]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [route]);

  if (loading) {
    return (
      <div className="min-h-screen nb-dot-bg flex items-center justify-center px-6">
        <div className="bg-white border-2 border-black nb-shadow-lg rounded-2xl px-8 py-6">
          <p className="font-display text-xl font-extrabold tracking-tight text-black">
            Loading Resonance...
          </p>
        </div>
      </div>
    );
  }

  const viewKey =
    firebaseUser && !emailVerified
      ? 'verify-gate'
      : !firebaseUser
        ? route === 'auth'
          ? 'auth'
          : 'landing'
        : route;

  const renderContent = () => {
    if (firebaseUser && !emailVerified) {
      return <VerifyEmailGate />;
    }

    if (!firebaseUser) {
      if (route === 'auth') {
        return <AuthView />;
      }
      return <LandingView onGetStarted={() => setRoute('auth')} />;
    }

    switch (route) {
      case 'interview':
        return <InterviewView onCompleteNavigate={() => setRoute('preferences')} />;
      case 'preferences':
        return <PreferencesView onContinueToMatches={() => setRoute('match')} />;
      case 'match':
        return <MatchView onGoToInterview={() => setRoute('interview')} />;
      case 'community':
        return <CommunityView />;
      case 'security':
        return <SessionSecurityView />;
      case 'admin':
        return isAdmin ? <AdminOpsView /> : <MatchView onGoToInterview={() => setRoute('interview')} />;
      default:
        return <MatchView onGoToInterview={() => setRoute('interview')} />;
    }
  };

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <Navbar currentRoute={route} onNavigate={setRoute} />
      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={viewKey}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ResonanceShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
