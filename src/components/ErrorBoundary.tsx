import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something interrupted your Resonance session.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          friendly = parsed.error.includes('Missing or insufficient permissions')
            ? 'You do not have permission for that action. Please verify your email or sign in again.'
            : parsed.error;
        }
      } catch {
        friendly = this.state.message;
      }

      return (
        <div className="min-h-screen nb-dot-bg text-black flex items-center justify-center px-6">
          <div className="max-w-md w-full bg-white border-2 border-black nb-shadow-lg rounded-2xl p-8">
            <p className="font-mono text-xs font-bold uppercase mb-3">Application Notice</p>
            <h1 className="font-display text-2xl font-extrabold mb-3">
              We paused to keep your data safe
            </h1>
            <p className="text-sm font-medium text-black/80 leading-relaxed mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="nb-btn-primary px-5 py-2.5 text-sm font-bold cursor-pointer"
            >
              Reload Resonance
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
