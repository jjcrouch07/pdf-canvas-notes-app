import { BookOpen, Columns2, FileText, Plus, X } from "lucide-react";
import { useState, type MouseEvent, type PointerEvent } from "react";
import type { Pane, Tab } from "../../workspace/model";
import { InlineRename } from "../docks/InlineRename";
import { TabMenu } from "./TabMenu";

export interface TabStripProps {
  pane: Pane;
  focused: boolean;
  title: (t: Tab) => string;
  /** The text the rename field starts with, when it differs from the shown title (a copy's "(2)" is not part of the name). */
  editTitle?: (t: Tab) => string;
  /** When given, a tab can be renamed: double-click it, or use the tab menu. */
  onRenameTab?: (tab: Tab, title: string) => void;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNewNote: () => void;
  onSplit: () => void;
  onClosePane: () => void;
  /** The tab menu: split the pane's active tab, or send a tab to the next pane. */
  onSplitTab: (zone: "right" | "bottom") => void;
  onMoveTab: (tabId: string) => void;
  /** Pointer-down on a tab starts a drag (the strip's own click still activates). */
  onTabPointerDown?: (e: PointerEvent<HTMLElement>, tabId: string, label: string) => void;
}

/** One pane's tabs, then the new-note, split and close-pane controls. */
export function TabStrip(p: TabStripProps) {
  const [menu, setMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const closeMenu = () => setMenu(null);
  const openMenu = (tabId: string, x: number, y: number) => {
    if (tabId !== p.pane.active) p.onActivate(tabId); // the split acts on the active tab, so the menu's tab becomes it
    setMenu({ x, y, tabId });
  };
  const menuTab = menu ? p.pane.tabs.find((t) => t.id === menu.tabId) : undefined;
  // A lone note tab cannot split off (it would leave an empty pane); a book tab can always open a second copy.
  const canSplit = !!menuTab && (menuTab.kind === "book" || p.pane.tabs.length > 1);
  const onContext = (e: MouseEvent, tabId: string) => { e.preventDefault(); openMenu(tabId, e.clientX, e.clientY); };
  return (
    <div className="ptabs" role="tablist" aria-label="Open tabs">
      {p.pane.tabs.map((t) => {
        const name = p.title(t);
        const on = t.id === p.pane.active;
        return (
          <div key={t.id} className={`ptab${on ? " on" : ""}`} onContextMenu={(e) => onContext(e, t.id)}>
            {renaming === t.id && p.onRenameTab ? (
              <span className="ptab-main ptab-editing">
                {t.kind === "book" ? <BookOpen size={13} strokeWidth={2.2} aria-hidden /> : <FileText size={13} strokeWidth={2.2} aria-hidden />}
                <InlineRename
                  value={p.editTitle ? p.editTitle(t) : name}
                  label="Tab name"
                  onCommit={(next) => { setRenaming(null); p.onRenameTab?.(t, next); }}
                  onCancel={() => setRenaming(null)}
                />
              </span>
            ) : (
              <button
                type="button"
                role="tab"
                className="ptab-main"
                aria-selected={on}
                data-tab={t.id}
                onClick={() => p.onActivate(t.id)}
                onDoubleClick={p.onRenameTab ? () => setRenaming(t.id) : undefined}
                onPointerDown={(e) => p.onTabPointerDown?.(e, t.id, name)}
              >
                {t.kind === "book" ? <BookOpen size={13} strokeWidth={2.2} aria-hidden /> : <FileText size={13} strokeWidth={2.2} aria-hidden />}
                <span className="ptab-name">{name}</span>
              </button>
            )}
            <button type="button" className="x" aria-label={`Close ${name}`} title="Close tab" onClick={() => p.onClose(t.id)}>
              <X size={12} strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        );
      })}
      <div className="pgrow">
        <button
          type="button"
          className="btn ghost icon"
          aria-label="Tab menu"
          title="Tab menu"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu(p.pane.active, r.left, r.bottom + 2); }}
        >
          <span aria-hidden>⋯</span>
        </button>
        <button type="button" className="btn ghost icon" aria-label="New note" title="New note" onClick={p.onNewNote}><Plus size={15} strokeWidth={2.2} aria-hidden /></button>
        <button type="button" className="btn ghost icon" aria-label="Split pane" title="Split: open this tab again on the right" onClick={p.onSplit}><Columns2 size={15} strokeWidth={2.2} aria-hidden /></button>
        <button type="button" className="btn ghost icon" aria-label="Close pane" title="Close pane" onClick={p.onClosePane}><X size={15} strokeWidth={2.2} aria-hidden /></button>
      </div>
      {menu && (
        <TabMenu
          x={menu.x}
          y={menu.y}
          canSplit={canSplit}
          onSplitRight={() => p.onSplitTab("right")}
          onSplitBelow={() => p.onSplitTab("bottom")}
          onMoveToOther={() => p.onMoveTab(menu.tabId)}
          onRename={p.onRenameTab ? () => setRenaming(menu.tabId) : undefined}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
