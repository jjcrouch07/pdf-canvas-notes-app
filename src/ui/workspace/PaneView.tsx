import type { MouseEvent, ReactNode } from "react";
import { activeTab, type Pane, type Tab } from "../../workspace/model";
import { TabStrip } from "./TabStrip";

export interface PaneViewProps {
  pane: Pane;
  focused: boolean;
  title: (t: Tab) => string;
  renderTab: (pane: Pane, tab: Tab, focused: boolean) => ReactNode;
  onFocus: () => void;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNewNote: () => void;
  onSplit: () => void;
  onClosePane: () => void;
}

export function PaneView(p: PaneViewProps) {
  const tab = activeTab(p.pane);
  // Strip buttons make their own change from the same workspace; letting this also run would overwrite it.
  const onClick = (e: MouseEvent) => {
    if (p.focused) return;
    if ((e.target as Element).closest(".ptabs button")) return;
    p.onFocus();
  };
  return (
    <div className={`pane${p.focused ? " focus" : ""}`} data-pane={p.pane.id} onClick={onClick}>
      <TabStrip
        pane={p.pane}
        focused={p.focused}
        title={p.title}
        onActivate={p.onActivate}
        onClose={p.onClose}
        onNewNote={p.onNewNote}
        onSplit={p.onSplit}
        onClosePane={p.onClosePane}
      />
      <div className="pane-body" key={tab.id}>{p.renderTab(p.pane, tab, p.focused)}</div>
    </div>
  );
}
