import { Check, ChevronDown, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { allTags } from "../core/labels";
import { displayName, type RecentNotebook } from "../core/recent";
import { Modal } from "./Modal";
import { TagEditor, withPending } from "./docks/TagEditor";
import { InlineRename } from "./docks/InlineRename";
import { RowMenu, type MenuEntry } from "./docks/RowMenu";
import type { Rect } from "./docks/placeMenu";

interface Props {
  name: string | null;
  recent: RecentNotebook[];
  currentFolder: string | null;
  disabled: boolean;
  onPick: (folder: string) => void;
  /** True for a notebook open in another window (it is marked, and cannot be removed from the list). */
  openElsewhere?: (folder: string) => boolean;
  onNew: () => void;
  onOpenFolder: () => void;
  notebooksFolder: string | null;
  onSetNotebooksFolder: () => void;
  onRename: (folder: string, name: string) => void;
  onRemove: (folder: string) => void;
  onReveal: (folder: string) => void;
  /** Sets the tags of the OPEN notebook (they live in its own file). */
  onSetTags?: (folder: string, tags: string[]) => void;
}

/** Sections by name with their notebooks (keeping the list's order inside each), loose notebooks last. Headings only when any notebook has a section. */
export function groupBySection(list: RecentNotebook[]): { section: string | null; items: RecentNotebook[] }[] {
  if (!list.some((r) => r.section)) return [{ section: null, items: list }];
  const names = [...new Set(list.flatMap((r) => (r.section ? [r.section] : [])))].sort((a, b) => a.localeCompare(b));
  const groups = names.map((n) => ({ section: n as string | null, items: list.filter((r) => r.section === n) }));
  const loose = list.filter((r) => !r.section);
  return loose.length ? [...groups, { section: null, items: loose }] : groups;
}

/** Notebooks that have every active tag (case-insensitive); with none active, all of them. */
export function filterByTags(list: RecentNotebook[], active: readonly string[]): RecentNotebook[] {
  if (active.length === 0) return list;
  return list.filter((r) => active.every((a) => (r.tags ?? []).some((t) => t.toLowerCase() === a.toLowerCase())));
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };

type Menu = { kind: "edit" | "row"; folder: string; anchor: Rect };

/** The notebook name at the top of the tree, with a panel listing every notebook and a menu per notebook. */
export function NotebookSwitcher({ name, recent, currentFolder, disabled, onPick, openElsewhere, onNew, onOpenFolder, notebooksFolder, onSetNotebooksFolder, onRename, onRemove, onReveal, onSetTags }: Props) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [activeRaw, setActive] = useState<string[]>([]);
  const [tagging, setTagging] = useState<{ folder: string; draft: string[] } | null>(null);
  const pendingTag = useRef("");

  const close = () => { setOpen(false); setRenaming(null); setMenu(null); };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      const t = e.target as Node;
      if (root.current?.contains(t) || (t instanceof Element && t.closest(".dk-menu"))) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || menu) return; // an open menu handles its own Escape
      if ((e.target as Element | null)?.closest?.(".dk-rename")) return; // the rename field cancels itself
      if (renaming) setRenaming(null); else close();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open, menu, renaming]);

  // A chosen tag that no notebook has any more (it was removed) must not keep hiding every notebook.
  const knownTags = allTags(recent.map((r) => r.tags));
  const active = activeRaw.filter((a) => knownTags.some((t) => t.toLowerCase() === a.toLowerCase()));
  const closeMenu = () => setMenu(null);
  const find = (folder: string) => recent.find((r) => r.folder === folder);

  const items = (m: Menu): MenuEntry[] => {
    const tagsEntry: MenuEntry[] = onSetTags
      ? [{ label: m.folder === currentFolder ? "Tags…" : "Tags… (open it first)", disabled: m.folder !== currentFolder, onSelect: () => setTagging({ folder: m.folder, draft: find(m.folder)?.tags ?? [] }) }]
      : [];
    if (m.kind === "edit") {
      return [
        ...tagsEntry,
        { label: "Rename notebook", disabled: !!find(m.folder)?.fresh, onSelect: () => { setOpen(true); setRenaming(m.folder); } },
        { label: "Show in Finder", onSelect: () => onReveal(m.folder) },
        { label: "All notebooks", onSelect: () => { setOpen(true); setRenaming(null); } },
      ];
    }
    return [
      ...tagsEntry,
      { label: find(m.folder)?.fresh ? "Rename (open it once first)" : "Rename", disabled: !!find(m.folder)?.fresh, onSelect: () => setRenaming(m.folder) },
      { label: "Show in Finder", onSelect: () => onReveal(m.folder) },
      "separator",
      { label: "Remove from list", danger: true, disabled: m.folder === currentFolder || !!openElsewhere?.(m.folder), onSelect: () => { close(); onRemove(m.folder); } },
    ];
  };

  return (
    <div ref={root} className="dk-nb">
      <div className="dk-nb-head">
        <button type="button" className="dk-nb-switch" onClick={() => { setMenu(null); setOpen((o) => !o); }} aria-expanded={open} aria-haspopup="dialog" disabled={disabled}>
          <span className="dk-nb-swatch" />
          <span className="dk-nb-name">{name ?? "No notebook open"}</span>
          <ChevronDown size={16} strokeWidth={2} />
        </button>
        <button
          type="button"
          className="dk-ib"
          aria-label="Edit this notebook"
          aria-haspopup="menu"
          disabled={disabled || !currentFolder}
          onClick={(e) => currentFolder && setMenu({ kind: "edit", folder: currentFolder, anchor: rectOf(e.currentTarget) })}
        >
          <Pencil size={14} strokeWidth={2} />
        </button>
      </div>
      {open && (
        <div className="dk-nb-panel" role="dialog" aria-label="Notebooks">
          <div className="dk-nb-cap">Your notebooks</div>
          {recent.length === 0 && <p className="dk-nb-empty">No notebooks yet.</p>}
          {knownTags.length > 0 && (
            <div className="dk-chips dk-filter" role="group" aria-label="Filter by tag">
              {knownTags.map((t) => {
                const on = active.some((a) => a.toLowerCase() === t.toLowerCase());
                return <button key={t} type="button" className={"dk-tagchip dk-tagchip--btn" + (on ? " on" : "")} aria-pressed={on} onClick={() => setActive((cur) => (on ? cur.filter((a) => a.toLowerCase() !== t.toLowerCase()) : [...cur, t]))}>{t}</button>;
              })}
            </div>
          )}
          {recent.length > 0 && filterByTags(recent, active).length === 0 && <p className="dk-nb-empty">No notebook has all of those tags.</p>}
          {groupBySection(filterByTags(recent, active)).map((g) => (
            <div key={g.section ?? "none"} className="dk-nb-grp">
              {(g.section || recent.some((r) => r.section)) && <div className="dk-nb-sec">{g.section ?? "No section"}</div>}
            {g.items.map((r) => {
              const current = r.folder === currentFolder;
              const label = displayName(r);
              return (
                <div key={r.folder} data-folder={r.folder} className={"dk-nb-row" + (current ? " dk-nb-row--cur" : "")}>
                  {renaming === r.folder ? (
                    <InlineRename value={label} label="Notebook name" onCommit={(n) => { setRenaming(null); onRename(r.folder, n); }} onCancel={() => setRenaming(null)} />
                  ) : (
                    <button type="button" className="dk-nb-main" aria-current={current || undefined} onClick={() => { if (!current) { close(); onPick(r.folder); } }}>
                      <span className="dk-nb-nm">
                        <b>{label}</b>
                        <span>{r.fresh ? "Not opened yet" : `${plural(r.books, "textbook")} · ${plural(r.notes, "note")}`}{r.tags?.length ? ` · ${r.tags.join(", ")}` : ""}{openElsewhere?.(r.folder) ? " · Open in another window" : ""}</span>
                      </span>
                      {current && <Check size={14} strokeWidth={2.5} aria-label="Open now" />}
                    </button>
                  )}
                  <button type="button" className="dk-ib" aria-label={`Actions for ${label}`} aria-haspopup="menu" onClick={(e) => setMenu({ kind: "row", folder: r.folder, anchor: rectOf(e.currentTarget) })}>
                    <MoreHorizontal size={14} strokeWidth={2} />
                  </button>
                </div>
              );
            })}
            </div>
          ))}
          <hr className="dk-menu-sep" />
          <button type="button" className="dk-nb-act" onClick={() => { close(); onNew(); }}><Plus size={14} strokeWidth={2.5} />New notebook</button>
          <button type="button" className="dk-nb-act" onClick={() => { close(); onOpenFolder(); }}>Open a notebook folder</button>
          <button type="button" className="dk-nb-act" onClick={() => { close(); onSetNotebooksFolder(); }} title={notebooksFolder ?? undefined}>
            {notebooksFolder ? `Notebooks folder: ${notebooksFolder.split("/").filter(Boolean).pop() ?? notebooksFolder}` : "Set notebooks folder…"}
          </button>
        </div>
      )}
      {tagging && onSetTags && (
        <Modal
          title="Tags" confirmLabel="Save"
          body="Mark this class, for example Gen-Ed or Major."
          extra={<TagEditor tags={tagging.draft} suggestions={allTags(recent.map((r) => r.tags))} label="Tags" pendingRef={pendingTag} onChange={(draft) => setTagging({ folder: tagging.folder, draft })} />}
          onConfirm={() => { onSetTags(tagging.folder, withPending(tagging.draft, pendingTag.current, knownTags)); pendingTag.current = ""; setTagging(null); }}
          onCancel={() => { pendingTag.current = ""; setTagging(null); }}
        />
      )}
      {menu && find(menu.folder) && (
        <RowMenu anchor={menu.anchor} label={menu.kind === "edit" ? "Edit this notebook" : `Actions for ${displayName(find(menu.folder)!)}`} items={items(menu)} onClose={closeMenu} />
      )}
    </div>
  );
}
