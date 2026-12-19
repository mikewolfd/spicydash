import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  title?: string;
  detail?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

/**
 * Catches unexpected runtime errors inside lazy-loaded views or drawers so
 * CivicLedger shows a recoverable fallback instead of blanking the page.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught rendering error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: null });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 py-10">
          <LiveErrorPanel
            title={this.props.title ?? 'Something went wrong loading this view'}
            detail={
              this.props.detail ??
              this.state.errorMessage ??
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
