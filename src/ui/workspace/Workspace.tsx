import type { ReactNode } from "react";
import type { LayoutNode } from "../../workspace/tree";
import {
  activateTab,
  closePane,
  closeTab,
  focusPane,
  splitActive,
  type Pane,
  type Tab,
  type Workspace as WorkspaceModel,
} from "../../workspace/model";
import { PaneView } from "./PaneView";
import "./workspace.css";

export interface WorkspaceProps {
  ws: WorkspaceModel;
  /** Gets an updater, applied by the owner to its latest workspace (not the one this render saw). */
  onChange: (update: (w: WorkspaceModel) => WorkspaceModel) => void;
  renderTab: (pane: Pane, tab: Tab, focused: boolean) => ReactNode;
  tabTitle: (tab: Tab) => string;
  onNewNote: (paneId: string) => void;
  empty: ReactNode;
}

/** The layout tree as nested flex splits, each leaf a pane with its own tabs. */
export function Workspace(p: WorkspaceProps) {
  const { ws, onChange } = p;
  if (!ws.root) return <div className="ws-empty">{p.empty}</div>;

  const render = (node: LayoutNode): ReactNode => {
    if (node.t === "pane") {
      const pane = ws.panes[node.id];
      if (!pane) return null;
      return (
        <PaneView
          key={pane.id}
          pane={pane}
          focused={ws.focus === pane.id}
          title={p.tabTitle}
          renderTab={p.renderTab}
          onFocus={() => onChange((w) => focusPane(w, pane.id))}
          onActivate={(tabId) => onChange((w) => activateTab(w, pane.id, tabId))}
          onClose={(tabId) => onChange((w) => closeTab(w, tabId))}
          onNewNote={() => p.onNewNote(pane.id)}
          onSplit={() => onChange((w) => splitActive(w, pane.id, "right"))}
          onClosePane={() => onChange((w) => closePane(w, pane.id))}
        />
      );
    }
    return (
      <div className={`split ${node.dir}`}>
        {node.kids.map((kid, i) => (
          <div
            key={kid.t === "pane" ? kid.id : `s${i}`}
            className="cell"
            style={{ flex: `${node.sizes[i]} 1 0` }}
          >
            {render(kid)}
          </div>
        ))}
      </div>
    );
  };

  return <div className="tiles">{render(ws.root)}</div>;
}
