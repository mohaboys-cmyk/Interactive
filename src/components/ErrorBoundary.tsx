import React from 'react';
import { Logo } from './Logo';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center p-6 text-center">
          <Logo size={42} />
          <h1 className="mt-5 font-display text-xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-md break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-11 px-6 rounded-xl accent-gradient-bg text-white text-sm font-semibold cursor-pointer"
          >
            Reload interactive
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
