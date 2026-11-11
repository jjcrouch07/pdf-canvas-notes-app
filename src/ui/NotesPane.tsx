import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import type { Highlight } from "../core/types";
import { noteExtensions } from "../editor/extensions";

export const HIGHLIGHT_DRAG_TYPE = "application/x-pdfnotes-highlight";

export interface NotesHandle {
  insertQuote(h: Highlight): void;
  scrollToQuote(index: number): void;
  scrollToTop(): void;
}

interface Props {
  resetKey: string;
  doc: JSONContent | undefined;
  highlights: Highlight[];
  labelOf: (page: number) => string;
  onJump: (highlightId: string) => void;
  onChange: (doc: JSONContent) => void;
  ref?: Ref<NotesHandle>;
}

const EMPTY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export function NotesPane(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const focused = useRef(false);

  const extensions = useMemo(
    () =>
      noteExtensions(
        { onJump: (id) => latest.current.onJump(id), labelOf: (p) => latest.current.labelOf(p) },
        { getHighlights: () => latest.current.highlights, labelOf: (p) => latest.current.labelOf(p) },
      ),
    [],
  );

  const editor = useEditor({
    extensions,
    content: props.doc ?? EMPTY,
    onUpdate: ({ editor: e }) => latest.current.onChange(e.getJSON()),
    onFocus: () => { focused.current = true; },
    editorProps: {
      attributes: { class: "notes-editor", "aria-label": "Chapter notes" },
      handleDrop: (view, event) => {
        const id = event.dataTransfer?.getData(HIGHLIGHT_DRAG_TYPE);
        const h = id ? latest.current.highlights.find((x) => x.id === id) : undefined;
        if (!h) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.doc.content.size;
        editorRef.current?.chain().insertContentAt(at, { type: "highlightQuote", attrs: { highlightId: h.id, text: h.text, page: h.page } }).run();
        return true;
      },
    },
  });
  const editorRef = useRef(editor);
  editorRef.current = editor;

  // Swap the document when the chapter changes (the parent has already saved the old one).
  useEffect(() => {
    if (!editor) return;
    editor.commands.setContent(latest.current.doc ?? EMPTY, { emitUpdate: false });
    editor.commands.setTextSelection(1);
    focused.current = false;
  }, [editor, props.resetKey]);

  useImperativeHandle(props.ref, () => ({
    insertQuote(h) {
      const e = editorRef.current;
      if (!e) return;
      const chain = focused.current ? e.chain().focus() : e.chain().focus("end");
      chain.insertHighlightQuote({ highlightId: h.id, text: h.text, page: h.page }).run();
    },
    scrollToQuote(index) {
      const nodes = editorRef.current?.view.dom.querySelectorAll("blockquote[data-highlight-quote]");
      const el = nodes?.[index] as HTMLElement | undefined;
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
    },
    scrollToTop() {
      editorRef.current?.view.dom.closest(".notes-scroll")?.scrollTo({ top: 0, behavior: "smooth" });
    },
  }));

  return (
    <div className="notes-scroll">
      <EditorContent editor={editor} />
    </div>
  );
}
