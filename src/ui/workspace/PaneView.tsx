import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { activeTab, type Pane, type Tab } from "../../workspace/model";
import { TabStrip } from "./TabStrip";

export interface ClipTarget { isTarget: boolean; onSet: () => void }

export interface PaneViewProps {
  pane: Pane;
  focused: boolean;
  title: (t: Tab) => string;
  editTitle?: (t: Tab) => string;
  onRenameTab?: (tab: Tab, title: string) => void;
  renderTab: (pane: Pane, tab: Tab, focused: boolean, clipTarget: ClipTarget | null) => ReactNode;
  onFocus: () => void;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNewNote: () => void;
  onSplit: () => void;
  onClosePane: () => void;
  /** Set for a note tab: whether this pane receives clips, and how to make it so. */
  clipTarget: ClipTarget | null;
  onSplitTab: (zone: "right" | "bottom") => void;
  onMoveTab: (tabId: string) => void;
  onTabPointerDown?: (e: PointerEvent<HTMLElement>, tabId: string, label: string) => void;
}

export function PaneView(p: PaneViewProps) {
  const tab = activeTab(p.pane);
  // Bubbles after the inner handler, so onFocus must be an updater on the latest workspace. Only when not focused, so
  // clicks inside a focused pane (typing in an editor) never re-render; strip buttons are left to their own change.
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
        editTitle={p.editTitle}
        onRenameTab={p.onRenameTab}
        onActivate={p.onActivate}
        onClose={p.onClose}
        onNewNote={p.onNewNote}
        onSplit={p.onSplit}
        onClosePane={p.onClosePane}
        onSplitTab={p.onSplitTab}
        onMoveTab={p.onMoveTab}
        onTabPointerDown={p.onTabPointerDown}
      />
      <div className="pane-body" key={tab.id}>{p.renderTab(p.pane, tab, p.focused, p.clipTarget)}</div>
    </div>
  );
}
