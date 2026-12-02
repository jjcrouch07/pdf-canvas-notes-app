import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

const styled = (text: string, attrs: Record<string, string>): JSONContent => ({ type: "text", text, marks: [{ type: "textStyle", attrs }] });
const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content: [{ type: "paragraph", content }] });
function make(...items: JSONContent[]): Editor {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: noteExtensions(),
    content: { type: "doc", content: [{ type: "bulletList", content: items }] },
  });
  return editor;
}
const lis = (e: Editor) => [...e.view.dom.querySelectorAll("li")] as HTMLElement[];

describe("list marker font", () => {
  it("the item takes the family and size of its first text", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia", fontSize: "18px" })));
    const li = lis(e)[0];
    expect(li.style.getPropertyValue("--marker-font-family")).toContain("Georgia");
    expect(li.style.getPropertyValue("--marker-font-size")).toBe("18px");
    expect(li.style.fontFamily).toBe(""); // the text itself is not restyled
  });
  it("a nested plain item resets the variables so it does not inherit its parent's marker font", () => {
    const e = make(item(styled("Big", { fontFamily: "Georgia", fontSize: "24px" })));
    // nest a plain item under the styled one
    const json = e.getJSON();
    const outer: JSONContent = json.content![0].content![0];
    outer.content!.push({ type: "bulletList", content: [item({ type: "text", text: "plain" })] });
    e.commands.setContent(json);
    const nested = lis(e)[1];
    expect(nested.style.getPropertyValue("--marker-font-family")).toBe("initial");
    expect(nested.style.getPropertyValue("--marker-font-size")).toBe("initial");
    expect(nested.style.getPropertyValue("--marker-color")).toBe("initial");
  });
  it("only the first text counts, and plain first text means no override", () => {
    const e = make(item({ type: "text", text: "plain " }, styled("later", { fontFamily: "Georgia" })));
    expect(lis(e)[0].style.getPropertyValue("--marker-font-family")).toBe("initial");
  });
  it("a new item keeps the font of the one before", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia" })));
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText) pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    e.view.someProp("handleTextInput", (f) => f(e.view, e.state.selection.from, e.state.selection.to, "x", () => e.state.tr.insertText("x")));
    if (!JSON.stringify(e.getJSON()).includes('"text":"x"')) e.view.dispatch(e.state.tr.insertText("x"));
    const items = e.getJSON().content?.[0].content ?? [];
    expect(JSON.stringify(items[1])).toContain("Georgia");
    expect(lis(e)[1].style.getPropertyValue("--marker-font-family")).toContain("Georgia");
  });
});
