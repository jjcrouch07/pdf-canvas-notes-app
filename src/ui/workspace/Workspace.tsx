import { Fragment, type PointerEvent, type ReactNode } from "react";
import type { LayoutNode } from "../../workspace/tree";
import {
  activateTab,
  activeTab,
  closePane,
  closeTab,
  focusPane,
  moveToOtherPane,
  setTarget,
  splitActive,
  type Pane,
  type Tab,
  type Workspace as WorkspaceModel,
} from "../../workspace/model";
import { ResizeBar } from "./ResizeBar";
import { PaneView, type ClipTarget } from "./PaneView";
import "./workspace.css";

export interface WorkspaceProps {
  ws: WorkspaceModel;
  /** Gets an updater, applied by the owner to its latest workspace (not the one this render saw). */
  onChange: (update: (w: WorkspaceModel) => WorkspaceModel) => void;
  renderTab: (pane: Pane, tab: Tab, focused: boolean, clipTarget: ClipTarget | null) => ReactNode;
  tabTitle: (tab: Tab) => string;
  /** What the rename field starts with, when that is not the shown title. */
  tabEditTitle?: (tab: Tab) => string;
  /** When given, tabs can be renamed from the tab bar. */
  onRenameTab?: (tab: Tab, title: string) => void;
  onNewNote: (paneId: string) => void;
  empty: ReactNode;
  /** Starts a drag of one of this workspace's tabs (see useWorkspaceDrag). */
  onTabPointerDown?: (e: PointerEvent<HTMLElement>, tabId: string, label: string) => void;
}

/** The layout tree as nested flex splits, each leaf a pane with its own tabs. */
export function Workspace(p: WorkspaceProps) {
  const { ws, onChange } = p;
  if (!ws.root) return <div className="ws-empty">{p.empty}</div>;

  const render = (node: LayoutNode, path: number[]): ReactNode => {
    if (node.t === "pane") {
      const pane = ws.panes[node.id];
      if (!pane) return null;
      const clipTarget: ClipTarget | null = activeTab(pane).kind === "note"
        ? { isTarget: ws.target === pane.id, onSet: () => onChange((w) => setTarget(w, pane.id)) }
        : null;
      return (
        <PaneView
          key={pane.id}
          pane={pane}
          focused={ws.focus === pane.id}
          title={p.tabTitle}
          editTitle={p.tabEditTitle}
          onRenameTab={p.onRenameTab}
          renderTab={p.renderTab}
          onFocus={() => onChange((w) => focusPane(w, pane.id))}
          onActivate={(tabId) => onChange((w) => activateTab(w, pane.id, tabId))}
          onClose={(tabId) => onChange((w) => closeTab(w, tabId))}
          onNewNote={() => p.onNewNote(pane.id)}
          onSplit={() => onChange((w) => splitActive(w, pane.id, "right"))}
          onClosePane={() => onChange((w) => closePane(w, pane.id))}
          clipTarget={clipTarget}
          onSplitTab={(zone) => onChange((w) => splitActive(w, pane.id, zone))}
          onMoveTab={(tabId) => onChange((w) => moveToOtherPane(w, tabId))}
          onTabPointerDown={p.onTabPointerDown}
        />
      );
    }
    return (
      <div className={`split split-${node.dir}`}>
        {node.kids.map((kid, i) => (
          <Fragment key={kid.t === "pane" ? kid.id : `s${i}`}>
            {i > 0 && <ResizeBar ws={ws} path={path} index={i - 1} dir={node.dir} onChange={onChange} />}
            <div className="cell" style={{ flex: `${node.sizes[i]} 1 0` }}>
              {render(kid, [...path, i])}
            </div>
          </Fragment>
        ))}
      </div>
    );
  };

  return <div className="tiles">{render(ws.root, [])}</div>;
}
