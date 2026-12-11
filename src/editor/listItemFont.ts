import { Extension } from "@tiptap/core";
import type { Mark, Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Font attributes of the first text in a list item, as marker CSS variables (empty when that text has no font set).
 * An item with no text yet takes `pending`, the marks the next typed character will get (a new item inherits them on Enter).
 */
function firstTextStyle(item: PmNode, pending: readonly Mark[] | null): string {
  // Custom properties inherit, so every item states all three; `initial` keeps a nested item from taking its parent's font.
  let family = "initial", size = "initial", color = "initial";
  let done = false;
  const apply = (marks: readonly Mark[]) => {
    const a = (marks.find((m) => m.type.name === "textStyle")?.attrs ?? {}) as Record<string, string | null>;
    if (a.fontFamily) family = a.fontFamily;
    if (a.fontSize) size = a.fontSize;
    if (a.color) color = a.color;
  };
  item.descendants((node) => {
    if (done) return false;
    if (!node.isText) return;
    done = true;
    apply(node.marks);
    return false;
  });
  if (!done && pending) apply(pending);
  return `--marker-font-family: ${family};--marker-font-size: ${size};--marker-color: ${color};`;
}

/** Start position of the empty paragraph the caret is in, when that paragraph is a list item's first line; else null. */
function emptyItemLine(state: EditorState): number | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type.name !== "paragraph" || $from.parent.content.size !== 0 || $from.depth < 2) return null;
  return $from.node($from.depth - 1).type.name === "listItem" ? $from.before() : null;
}

/**
 * A font picked on an empty bullet (or carried over from the previous one on Enter) is only the editor's pending
 * "stored marks", which ProseMirror drops the moment the caret leaves. This remembers them per empty bullet, follows the
 * bullet through edits, and hands them back when the caret returns to it.
 */
const pendingKey = new PluginKey<Map<number, readonly Mark[]>>("listItemFontPending");

/**
 * The marker (number or bullet) belongs to the list item, not to its text, so it ignores the font set on the text.
 * The item carries the first text's font, size and color as CSS variables that `li::marker` reads (see styles.css), so the marker matches without restyling the item's other text.
 */
export const ListItemFont = Extension.create({
  name: "listItemFont",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: pendingKey,
        state: {
          init: () => new Map<number, readonly Mark[]>(),
          apply(tr, value, oldState, newState) {
            const next = new Map<number, readonly Mark[]>();
            for (const [pos, marks] of value) {
              const mapped = tr.mapping.mapResult(pos);
              if (!mapped.deleted) next.set(mapped.pos, marks);
            }
            // The caret was in an empty bullet and has moved off it: remember what it had pending.
            const was = emptyItemLine(oldState);
            if (was != null && (tr.selectionSet || tr.docChanged)) {
              const at = tr.mapping.map(was);
              const stillThere = emptyItemLine(newState) === at;
              if (!stillThere && oldState.storedMarks?.length) next.set(at, oldState.storedMarks);
            }
            // Anything typed into a remembered bullet, or a bullet that is no longer empty, is forgotten.
            for (const pos of [...next.keys()]) {
              const node = newState.doc.nodeAt(pos);
              if (!node || node.type.name !== "paragraph" || node.content.size !== 0) next.delete(pos);
            }
            return next;
          },
        },
        // Back in a remembered empty bullet with nothing pending: give it its font again.
        appendTransaction(trs, _old, newState) {
          if (newState.storedMarks || !trs.some((t) => t.selectionSet || t.docChanged)) return null;
          const at = emptyItemLine(newState);
          const marks = at == null ? undefined : pendingKey.getState(newState)?.get(at);
          return marks?.length ? newState.tr.setStoredMarks([...marks]) : null;
        },
      }),
      new Plugin({
        key: new PluginKey("listItemFont"),
        // ProseMirror drops stored marks on any doc change, so nesting or lifting an empty item (Tab / Shift+Tab)
        // would lose the font it was about to type in. Carry them over while the caret stays on an empty line.
        appendTransaction(trs, oldState, newState) {
          const kept = oldState.storedMarks;
          if (!kept?.length || newState.storedMarks || !trs.some((t) => t.docChanged)) return null;
          const { $from, empty } = newState.selection;
          const wasEmptyLine = oldState.selection.$from.parent.content.size === 0;
          if (!empty || !wasEmptyLine || !$from.parent.isTextblock || $from.parent.content.size !== 0) return null;
          return newState.tr.setStoredMarks(kept);
        },
        props: {
          decorations(state) {
            const out: Decoration[] = [];
            const { from, empty } = state.selection;
            state.doc.descendants((node, pos) => {
              if (node.type.name !== "listItem") return;
              // Only the item holding the caret can have a pending font.
              const pending = empty && from > pos && from < pos + node.nodeSize ? state.storedMarks : null;
              const style = firstTextStyle(node, pending);
              out.push(Decoration.node(pos, pos + node.nodeSize, { style }));
            });
            return DecorationSet.create(state.doc, out);
          },
        },
      }),
    ];
  },
});
