import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { BOX_MAX_H, placeCommentBox } from "../core/commentBox";
import { commentAt, commentById, commitComment } from "../editor/commentMark";
import { CommentBox } from "./CommentBox";
import { createCommentHover, type CommentHover } from "./commentHover";

interface Open { id: string; editing: boolean; source: "hover" | "caret" }

/**
 * The hover box for note comments. Hover on commented text (or the caret inside it) opens the box beside the page;
 * `openNew` opens a freshly added comment already in edit mode.
 */
export function useCommentBox(editor: Editor | null, workEl: RefObject<HTMLDivElement | null>, pageEl: RefObject<HTMLDivElement | null>): { node: ReactNode; openNew: (id: string) => void } {
  const [open, setOpen] = useState<Open | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const hoverRef = useRef<CommentHover | null>(null);
  if (!hoverRef.current) hoverRef.current = createCommentHover({ onOpen: (id) => setOpen({ id, editing: false, source: "hover" }), onClose: () => setOpen(null) });
  const hover = hoverRef.current;
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => () => hover.dispose(), [hover]);

  // Hover on commented text.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;
    const spanOf = (t: EventTarget | null) => (t instanceof Element ? (t.closest("span[data-comment]") as HTMLElement | null) : null);
    const over = (e: MouseEvent) => { const s = spanOf(e.target); if (s?.dataset.commentId) hover.enter(s.dataset.commentId); };
    const out = (e: MouseEvent) => {
      const s = spanOf(e.target);
      if (!s) return;
      const to = spanOf(e.relatedTarget);
      if (to && to.dataset.commentId === s.dataset.commentId) return;
      hover.leave();
    };
    dom.addEventListener("mouseover", over);
    dom.addEventListener("mouseout", out);
    return () => { dom.removeEventListener("mouseover", over); dom.removeEventListener("mouseout", out); };
  }, [editor, hover]);

  // Caret inside commented text opens the box too (keyboard path); it never steals focus.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const onSel = () => {
      const { from, empty } = editor.state.selection;
      const c = empty ? commentAt(editor.state, from) : null;
      if (c) {
        hover.reset();
        setOpen((prev) => (prev?.editing ? prev : { id: c.id, editing: false, source: "caret" }));
      } else {
        setOpen((prev) => {
          if (!(prev && prev.source === "caret" && !prev.editing)) return prev;
          hover.reset();
          return null;
        });
      }
    };
    editor.on("selectionUpdate", onSel);
    return () => { editor.off("selectionUpdate", onSel); };
  }, [editor, hover]);

  // Scrolling closes the box, except while editing, when it just follows the text.
  useEffect(() => {
    const el = workEl.current;
    if (!el) return;
    const onScroll = () => {
      if (openRef.current?.editing) { bump(); return; }
      hover.reset();
      setOpen(null);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [workEl, hover]);

  // If the commented text is gone (deleted, undone), close the box.
  const range = open && editor && !editor.isDestroyed ? commentById(editor.state, open.id) : null;
  useEffect(() => {
    if (open && !range) { hover.reset(); setOpen(null); }
  }, [open, range, hover]);

  const openNew = useCallback((id: string) => { hover.reset(); hover.hold(); setOpen({ id, editing: true, source: "hover" }); }, [hover]);

  const close = (refocus = false) => { hover.reset(); setOpen(null); if (refocus) editor?.commands.focus(); };

  let node: ReactNode = null;
  if (open && range && editor && workEl.current && pageEl.current) {
    const r = pageEl.current.getBoundingClientRect();
    const w = workEl.current.getBoundingClientRect();
    const at = editor.view.coordsAtPos(range.from);
    const pos = placeCommentBox({ anchorTop: at.top, page: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, pane: { left: w.left, top: w.top, right: w.right, bottom: w.bottom }, boxH: BOX_MAX_H });
    node = createPortal(
      <CommentBox
        key={open.id} text={range.text} editing={open.editing} left={pos.left} top={pos.top}
        onEdit={() => { hover.hold(); setOpen({ ...open, editing: true }); }}
        onSave={(text, refocus) => {
          commitComment(editor, open.id, text, refocus);
          close(refocus);
        }}
        onDelete={() => { editor.commands.removeComment(open.id); close(); }}
        onHold={() => hover.hold()} onRelease={() => hover.release()}
      />,
      document.body,
    );
  }
  return { node, openNew };
}
