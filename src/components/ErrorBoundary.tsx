import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AsyncState } from './ui/AsyncState';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  title?: string;
  detail?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches unexpected runtime errors inside lazy-loaded views or drawers so
 * CivicLedger shows a recoverable, citizen-safe fallback instead of blanking
 * the page or exposing raw runtime exception messages (CL-UX-1 UX-22, UX-43).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught rendering error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
          <AsyncState
            kind="failed"
            subject="this view"
            title={this.props.title ?? 'Something went wrong loading this view'}
            detail={
              this.props.detail ??
              'Try reloading this view or returning to the home page.'
            }
            onRetry={this.handleReset}
            retryLabel="Try again"
          />
        </div>
      );
    }
    return this.props.children;
  }
}
