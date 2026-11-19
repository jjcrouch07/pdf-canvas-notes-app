import { BookOpen, Columns2, FileText, Plus, X } from "lucide-react";
import type { Pane, Tab } from "../../workspace/model";

export interface TabStripProps {
  pane: Pane;
  focused: boolean;
  title: (t: Tab) => string;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onNewNote: () => void;
  onSplit: () => void;
  onClosePane: () => void;
}

/** One pane's tabs, then the new-note, split and close-pane controls. */
export function TabStrip(p: TabStripProps) {
  return (
    <div className="ptabs" role="tablist" aria-label="Open tabs">
      {p.pane.tabs.map((t) => {
        const name = p.title(t);
        const on = t.id === p.pane.active;
        return (
          <div key={t.id} className={`ptab${on ? " on" : ""}`}>
            <button
              type="button"
              role="tab"
              className="ptab-main"
              aria-selected={on}
              data-tab={t.id}
              onClick={() => p.onActivate(t.id)}
            >
              {t.kind === "book" ? <BookOpen size={13} strokeWidth={2.2} aria-hidden /> : <FileText size={13} strokeWidth={2.2} aria-hidden />}
              <span className="ptab-name">{name}</span>
            </button>
            <button type="button" className="x" aria-label={`Close ${name}`} title="Close tab" onClick={() => p.onClose(t.id)}>
              <X size={12} strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        );
      })}
      <div className="pgrow">
        <button type="button" className="btn ghost icon" aria-label="New note" title="New note" onClick={p.onNewNote}><Plus size={15} strokeWidth={2.2} aria-hidden /></button>
        <button type="button" className="btn ghost icon" aria-label="Split pane" title="Split: open this tab again on the right" onClick={p.onSplit}><Columns2 size={15} strokeWidth={2.2} aria-hidden /></button>
        <button type="button" className="btn ghost icon" aria-label="Close pane" title="Close pane" onClick={p.onClosePane}><X size={15} strokeWidth={2.2} aria-hidden /></button>
      </div>
    </div>
  );
}
