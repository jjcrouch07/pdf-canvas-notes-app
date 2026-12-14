import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { exactStop } from "../core/tabKinds";
import { isTableCell } from "./noteTable/names";
import { offsetFromRoot } from "./tabMeasure";

/** A click this far (px) right of the last character of a line is in empty space, not on text. */
const END_SLACK = 4;

/**
 * Where a click puts a tab stop: the left edge of the character under the pointer, in unzoomed px from the text's left
 * edge (the same origin tabs are measured from). `posAtCoords` gives the nearest gap between characters, so a click on a
 * character's right half is moved back one. Null when the click is not on text (including empty space after the end of
 * a line) or lands outside 1..`maxPx`.
 */
export function stopFromClick(view: EditorView, clientX: number, clientY: number, maxPx: number): number | null {
  const hit = view.posAtCoords({ left: clientX, top: clientY });
  if (!hit) return null;
  const root = view.dom.getBoundingClientRect();
  const scale = view.dom.offsetWidth ? root.width / view.dom.offsetWidth : 1;
  if (!scale) return null;
  const gap = view.coordsAtPos(hit.pos).left;
  const $pos = view.state.doc.resolve(hit.pos);
  let pos = hit.pos;
  if (clientX < gap && $pos.parentOffset > 0) pos = hit.pos - 1;
  else if (clientX >= gap && $pos.parentOffset >= $pos.parent.content.size && clientX - gap > END_SLACK) return null;
  const left = pos === hit.pos ? gap : view.coordsAtPos(pos).left;
  return exactStop(offsetFromRoot({ left }, root, scale), maxPx);
}

/** Option-click a character to add a tab stop at its left edge on the selected lines. The selection does not move. */
export const OptionClickStop = Extension.create<{ maxPx: number }>({
  name: "optionClickStop",
  addOptions: () => ({ maxPx: 624 }),
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown: (view, event) => {
              if (!event.altKey || event.button !== 0) return false;
              const { $from } = view.state.selection;
              for (let d = $from.depth; d > 0; d--) {
                const name = $from.node(d).type.name;
                if (isTableCell(name)) return false;
              }
              const px = stopFromClick(view, event.clientX, event.clientY, options.maxPx);
              if (px === null) return false;
              event.preventDefault();
              editor.commands.addTabStopExact(px, options.maxPx);
              return true;
            },
          },
        },
      }),
    ];
  },
});
