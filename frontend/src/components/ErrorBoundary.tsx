import { Component, type ReactNode } from "react";

/** Keeps one broken page from blanking the whole site. Give it a `key` per page so moving on clears the error. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="wrap stack" style={{ padding: "64px 24px", minHeight: "50vh", alignItems: "flex-start" }} role="alert">
        <h1 style={{ fontSize: 44 }}>THIS PAGE HIT A PROBLEM</h1>
        <span>Your stake and cards are safe on-chain. Reload to pick up where you left off.</span>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
