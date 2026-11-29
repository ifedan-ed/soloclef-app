// A part of a layout that may go missing but never takes the layout with it
// (docs/data.md, "Layouts degrade"): the tab bar's unread badge, and anything
// else a layout draws from the server beside its screens. If the part throws
// while drawing, this draws nothing in its place, tells the layout
// (`onFailed`: the badge goes) and leaves one line on the server, as a
// screen's error boundary does (lib/errors/clientErrors.ts), under the
// part's name. Before, a badge that threw replaced the whole tab bar with the
// layout's error screen (2026-11-13).
//
// Nothing here guesses a value: the part is simply not shown. It is tried
// again when `resetKey` changes (the account, for the badge).
import { Component, type ReactNode } from "react";

import { reportScreenError } from "../lib/errors/clientErrors";

type Props = {
  /** The part's name in the report ("inbox-badge"). */
  name: string;
  children: ReactNode;
  onFailed?: () => void;
  /** A change of this draws the part again (after a failure). */
  resetKey?: unknown;
};

export class Degrade extends Component<Props, { failed: boolean; resetKey: unknown }> {
  state = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<{ failed: boolean }> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: { failed: boolean; resetKey: unknown }) {
    return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: Error): void {
    reportScreenError(error, `/layout/${this.props.name}`);
    this.props.onFailed?.();
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
