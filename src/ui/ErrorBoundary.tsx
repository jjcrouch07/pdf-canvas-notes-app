import { Component, type ErrorInfo, type ReactNode } from "react";

/** A last resort so a bad file or a rendering bug shows a message instead of a blank window. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(`App crashed: ${error.message}\n${error.stack ?? "(no stack)"}\n${info.componentStack ?? ""}`); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="welcome" style={{ height: "100%" }} role="alert">
        <h2>Something went wrong</h2>
        <p>Your notebook files were not changed. Reload to try again; if it keeps happening, the notebook folder may hold a damaged file.</p>
        <button className="btn pri" style={{ justifySelf: "center" }} onClick={() => window.location.reload()}>Reload</button>
      </main>
    );
  }
}
