import { Component, type ReactNode } from 'react';

/**
 * Keep one unreadable record or rendering fault from blanking the whole application.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="panel" role="alert">
        <h2>This page could not be displayed</h2>
        <p>
          Your saved records have not been changed. Reload the page or open another one. Contact
          your administrator if this continues.
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
