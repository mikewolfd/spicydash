import { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  isModuleLoadError,
  uncachedPageUrl,
} from '../utils/moduleLoadError';
import { trackClientError } from '../utils/telemetry';
import { AsyncState } from './ui/AsyncState';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  title?: string;
  detail?: string;
  /** Where the button leads after an unexpected error, and the words that say so. */
  onReset: () => void;
  resetLabel: string;
}

interface ErrorBoundaryState {
  failure: 'none' | 'download' | 'unexpected';
}

function loadCurrentVersion(): void {
  window.location.replace(uncachedPageUrl(window.location.href, Date.now().toString(36)));
}

/**
 * Catches unexpected runtime errors inside lazy-loaded views or drawers so
 * the site shows a recoverable, citizen-safe fallback instead of blanking
 * the page or exposing raw runtime exception messages (CL-UX-1 UX-22, UX-43).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failure: 'none' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { failure: isModuleLoadError(error) ? 'download' : 'unexpected' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught rendering error:', error, info.componentStack);
    trackClientError({
      surface: 'error_boundary',
      action_name: isModuleLoadError(error) ? 'chunk_load' : 'render_error',
      status: error.name || 'Error',
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.failure !== 'none' && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failure: 'none' });
    }
  }

  private handleReset = (): void => {
    this.setState({ failure: 'none' });
    this.props.onReset();
  };

  render(): ReactNode {
    const { failure } = this.state;
    if (failure === 'none') return this.props.children;
    const isDownload = failure === 'download';
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
        <AsyncState
          kind="failed"
          subject="this view"
          title={
            isDownload
              ? 'Part of this page did not download'
              : this.props.title ?? 'Something went wrong on this page'
          }
          detail={
            isDownload
              ? 'The connection dropped or the site was just updated. Reload the page to get the current version.'
              : this.props.detail ?? 'This is a fault on our side. Other pages still work.'
          }
          // React remembers a failed download, so showing the view again cannot work
          onRetry={isDownload ? loadCurrentVersion : this.handleReset}
          retryLabel={isDownload ? 'Reload page' : this.props.resetLabel}
        />
      </div>
    );
  }
}
