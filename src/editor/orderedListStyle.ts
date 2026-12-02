import { InputRule } from "@tiptap/core";
import { OrderedList } from "@tiptap/extension-list";
import type { NodeType } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { parseOrderedMarker, styleForNewList, type ListStyle } from "../core/listMarkers";

/**
 * OneNote-style ordered lists. The list's style lives in a `listStyle` attribute on the list
 * node (never in the prose). Typing `1. `, `A. `, `a. `, `I. ` or `i. ` starts a list; typing a
 * marker on an empty list item restyles (or converts) that item's list. New lists that have no
 * explicit style get the 1. / a. / i. ladder by nesting depth.
 */

const MARKER = /^(\d{1,4}|[A-Za-z]|[ivxlcdmIVXLCDM]+)[.)]\s$/;

function markerRule(type: NodeType): InputRule {
  return new InputRule({
    find: MARKER,
    handler: ({ state, range, match, chain }) => {
      const parsed = parseOrderedMarker(`${match[1]}${match[0].trim().slice(-1)}`);
      if (!parsed) return null;
      const $from = state.doc.resolve(range.from);
      if (!$from.parent.isTextblock) return null;
      const attrs = { listStyle: parsed.style, start: parsed.start, listSuffix: parsed.suffix };
      const inItem = $from.depth >= 2 && $from.node($from.depth - 1).type.name === "listItem";
      if (inItem) {
        if ($from.parent.textContent !== match[0]) return null; // only an empty item restyles (the typed space is already in the text)
        const listDepth = $from.depth - 2;
        const list = $from.node(listDepth);
        const listPos = $from.before(listDepth);
        if ($from.index(listDepth) === 0) {
          // First item: there is nothing above to leave alone, so the whole list changes.
          chain()
            .deleteRange(range)
            .command(({ tr }) => {
              tr.setNodeMarkup(listPos, type, { ...(list.type === type ? list.attrs : {}), ...attrs });
              return true;
            })
            .run();
          return;
        }
        // Later item: the items above keep their style; this item and the ones after start a new run.
        const itemPos = $from.before(listDepth + 1);
        chain()
          .deleteRange(range)
          .command(({ tr }) => {
            tr.split(itemPos, 1, [{ type, attrs }]);
            return true;
          })
          .run();
        return;
      }
      chain().deleteRange(range).wrapInList(type, attrs).run();
    },
  });
}

function depthStylePlugin(type: NodeType): Plugin {
  return new Plugin({
    key: new PluginKey("orderedListDepthStyle"),
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      const tr = state.tr;
      let changed = false;
      // Styles used so far at each depth, per top-level list; descendants() walks in document order.
      const seen = new Map<number, Map<number, ListStyle>>();
      state.doc.descendants((node, pos) => {
        if (node.type !== type) return;
        const $pos = state.doc.resolve(pos);
        let depth = 0;
        let root = pos;
        for (let d = 1; d <= $pos.depth; d++) {
          const name = $pos.node(d).type.name;
          if (name === "orderedList" || name === "bulletList") {
            if (depth === 0) root = $pos.before(d);
            depth++;
          }
        }
        const earlier = seen.get(root) ?? new Map<number, ListStyle>();
        seen.set(root, earlier);
        let style = node.attrs.listStyle as ListStyle | null;
        if (style == null) {
          style = styleForNewList(depth, earlier);
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, listStyle: style });
          changed = true;
        }
        earlier.set(depth, style);
      });
      return changed ? tr : null;
    },
  });
}

export const StyledOrderedList = OrderedList.extend({
  // Above ListItem's own Enter, so an empty item is handled here.
  priority: 200,
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyle: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-list-style"),
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.listStyle ? { "data-list-style": attrs.listStyle, style: `list-style-type: ${attrs.listSuffix === ")" ? `${attrs.listStyle}-paren` : attrs.listStyle}` } : {},
      },
      listSuffix: {
        default: ".",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-list-suffix") ?? ".",
        renderHTML: (attrs: Record<string, unknown>) => (attrs.listSuffix === ")" ? { "data-list-suffix": ")" } : {}),
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // Enter on an empty list item outdents one level, and leaves the list from the top level.
      // Stock TipTap sends the cursor out of the list when the empty item is nested.
      Enter: ({ editor }) => {
        const { selection } = editor.state;
        if (!selection.empty) return false;
        const { $from } = selection;
        const inItem = $from.depth >= 2 && $from.node($from.depth - 1).type.name === "listItem";
        if (!inItem || $from.parent.type.name !== "paragraph" || $from.parent.content.size !== 0) return false;
        return editor.commands.liftListItem("listItem");
      },
    };
  },
  addInputRules() {
    return [markerRule(this.type)];
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), depthStylePlugin(this.type)];
  },
});
