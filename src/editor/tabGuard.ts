import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { overflowed, type TabState } from "../core/tabGuard";
import { parseTabKinds } from "../core/tabKinds";
import { layoutTabs } from "./tabNode";

/** Where each tab of the paragraph that starts at `paraPos` currently lands. */
type Reader = (view: EditorView, paraPos: number, fresh: boolean) => TabState[];

/**
 * `fresh` lays the tabs out first. Without it the stops come from the last layout, which is what "before" must be: when
 * the browser types a character itself, the page already holds it by the time the editor hears about it.
 */
const readDom: Reader = (view, paraPos, fresh) => {
  if (fresh) layoutTabs(view);
  const para = view.nodeDOM(paraPos);
  if (!(para instanceof HTMLElement)) return [];
  return Array.from(para.querySelectorAll<HTMLElement>(".tab-char"), (el) => ({ stop: Number(el.dataset.stop), kind: el.dataset.kind ?? "left" }));
};

/** A seam for tests: jsdom has no layout, so they supply their own reader. */
export const tabGuardReader: { current: Reader | null } = { current: null };

const hasRightStop = (kinds: unknown): boolean => Object.values(parseTabKinds(kinds)).includes("right");

/**
 * Refuses a typed character that would make the text before a right tab too wide for its column. It lets the character
 * in, lays the tabs out, and if a right tab skipped to a later stop it puts the previous state back, all before the
 * browser paints, so the character simply never appears.
 */
export const TabGuard = Extension.create({
  name: "tabGuard",
  priority: 1000, // before the input rules, so every typed character passes through here first
  addProseMirrorPlugins() {
    let pending: { pos: number; before: TabState[] } | null = null;
    const read: Reader = (v, p, fresh) => (tabGuardReader.current ?? readDom)(v, p, fresh);
    return [
      new Plugin({
        props: {
          handleTextInput(view) {
            pending = null;
            const { $from } = view.state.selection;
            const para = $from.parent;
            console.warn("[guard] input", JSON.stringify({ text: para.textContent, kinds: para.attrs.tabKinds, kindsType: typeof para.attrs.tabKinds }));
            if (!para.isTextblock || !hasRightStop(para.attrs.tabKinds)) return false;
            let tabs = 0;
            para.forEach((n) => { if (n.type.name === "tab") tabs++; });
            if (!tabs) return false;
            const pos = $from.before();
            pending = { pos, before: read(view, pos, false) };
            console.warn("[guard] before", JSON.stringify(pending.before));
            return false; // never claim the input: the input rules and the default insert still run
          },
        },
        view: () => ({
          update(view, prev) {
            const p = pending;
            pending = null;
            if (!p || view.state.doc === prev.doc) return;
            const after = read(view, p.pos, true);
            console.warn("[guard] after", JSON.stringify(after), "blocked", overflowed(p.before, after));
            if (overflowed(p.before, after)) {
              view.updateState(prev);
              if (!tabGuardReader.current) layoutTabs(view);
            }
          },
        }),
      }),
    ];
  },
});
