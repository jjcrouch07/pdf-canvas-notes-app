import { Extension } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode, type Schema } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import { parseTabKinds, pruneKinds, type TabKinds } from "../core/tabKinds";

interface Carried { stops: number[]; kinds: TabKinds }

const isLine = (n: PMNode): boolean => n.type.name === "paragraph" || n.type.name === "heading";
const stopsOf = (n: PMNode): number[] => (n.attrs.tabStops as number[] | undefined) ?? [];

/** ProseMirror's typing wants a Slice, but a falsy result is how a handler passes the paste on to the default parser. */
const DEFAULT_PARSER = null as unknown as Slice;

/** One line of pasted plain text as inline content, with each tab character turned into a tab node. */
function inlineWithTabs(schema: Schema, line: string): PMNode[] {
  const out: PMNode[] = [];
  line.split("\t").forEach((part, i) => {
    if (i > 0) out.push(schema.nodes.tab.create());
    if (part) out.push(schema.text(part));
  });
  return out;
}

/**
 * Pasting merges the first pasted line into the line you paste on, so its tab stops would be lost. Remember the first
 * pasted line's stops (and kinds) and give them to the line the paste started in, but only when that line has none:
 * a line that already has stops keeps them. Whole lines pasted after the first carry their own stops already.
 */
export const PasteTabStops = Extension.create({
  name: "pasteTabStops",
  addProseMirrorPlugins() {
    let carried: Carried | null = null;
    return [
      new Plugin({
        props: {
          /** Pasted plain text with tab characters gets real tab nodes (so it lines up on the stops); text without tabs takes ProseMirror's own path. */
          clipboardTextParser(text, _$context, _plain, view) {
            const { schema } = view.state;
            if (!text.includes("\t") || !schema.nodes.tab) return DEFAULT_PARSER;
            const lines = text.split(/\r\n?|\n/);
            if (lines.length === 1) return new Slice(Fragment.from(inlineWithTabs(schema, lines[0])), 0, 0);
            return new Slice(Fragment.from(lines.map((l) => schema.nodes.paragraph.create(null, inlineWithTabs(schema, l)))), 1, 1);
          },
          transformPasted(slice) {
            const first = slice.content.firstChild;
            carried = first && isLine(first) && stopsOf(first).length ? { stops: stopsOf(first), kinds: pruneKinds(parseTabKinds(first.attrs.tabKinds), stopsOf(first)) } : null;
            return slice;
          },
        },
        appendTransaction(trs, _old, state) {
          const paste = trs.find((t) => t.getMeta("uiEvent") === "paste");
          const mine = carried;
          if (!paste) return null;
          carried = null;
          const step = paste.steps[0];
          if (!mine || !(step instanceof ReplaceStep)) return null;
          const at = paste.mapping.slice(1).map(step.from, -1);
          const $at = state.doc.resolve(Math.min(at, state.doc.content.size));
          for (let d = $at.depth; d > 0; d--) {
            const line = $at.node(d);
            if (!isLine(line)) continue;
            if (stopsOf(line).length) return null;
            return state.tr.setNodeMarkup($at.before(d), undefined, { ...line.attrs, tabStops: mine.stops, tabKinds: mine.kinds });
          }
          return null;
        },
      }),
    ];
  },
});
