import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });
const t = (text: string): JSONContent => ({ type: "text", text });
const TAB: JSONContent = { type: "tab" };
const make = (attrs: Record<string, unknown>, content: JSONContent[]): Editor =>
  (editor = new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", attrs, content }] } }));
/** The paragraph's children as short tokens: "lead", "tab", or the text. */
const tokens = (e: Editor): string[] =>
  Array.from(e.view.dom.querySelector("p")!.childNodes, (n) => {
    const el = n as HTMLElement;
    if (el.classList?.contains("tab-lead")) return "lead";
    if (el.classList?.contains("tab-char")) return "tab";
    if (el.tagName === "BR") return "br";
    return n.textContent ?? "";
  });

describe("TabLead", () => {
  it("puts a spacer at the start of every segment of a line that has a right stop", () => {
    const e = make({ tabStops: [36, 72], tabKinds: { "36": "right" } }, [t("C"), TAB, t("1"), TAB, t("4")]);
    expect(tokens(e)).toEqual(["lead", "C", "tab", "lead", "1", "tab", "lead", "4"]);
  });

  it("also starts a segment after a line break (Shift+Enter), so its tabs get their own spacer", () => {
    const e = make({ tabStops: [36], tabKinds: { "36": "right" } }, [t("C"), TAB, t("1"), { type: "hardBreak" }, t("O"), TAB, t("2")]);
    expect(tokens(e).filter((x) => x !== "br").join(",")).toBe("lead,C,tab,lead,1,lead,O,tab,lead,2");
    expect(tokens(e).indexOf("br") + 1).toBe(tokens(e).indexOf("lead", tokens(e).indexOf("br")));
  });

  it("adds no spacers when the line has no right stop", () => {
    const e = make({ tabStops: [36], tabKinds: { "36": "center" } }, [t("C"), TAB, t("1")]);
    expect(tokens(e)).toEqual(["C", "tab", "1"]);
  });

  it("adds no spacers to a line with no stops at all", () => {
    expect(tokens(make({}, [t("C"), TAB, t("1")]))).toEqual(["C", "tab", "1"]);
  });

  it("keeps spacers out of the text and the saved HTML", () => {
    const e = make({ tabStops: [36], tabKinds: { "36": "right" } }, [t("C"), TAB, t("1")]);
    expect(e.getText()).toBe("C\t1");
    expect(e.getHTML()).not.toContain("tab-lead");
  });

  it("text typed at the start of the line goes after its spacer", () => {
    const e = make({ tabStops: [36], tabKinds: { "36": "right" } }, [t("C"), TAB, t("1")]);
    e.commands.insertContentAt(1, "x");
    expect(tokens(e)[0]).toBe("lead");
    expect(e.getText().startsWith("xC")).toBe(true);
  });

  it("removes the spacers when the right stop becomes another kind", () => {
    const e = make({ tabStops: [36], tabKinds: { "36": "right" } }, [t("C"), TAB, t("1")]);
    e.commands.setTabStopKind({ stop: 36, kind: "center" });
    expect(tokens(e)).toEqual(["C", "tab", "1"]);
  });
});
