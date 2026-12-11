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
  it("a new item has the font of the one before it as soon as Enter is pressed, before any text is typed", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia", fontSize: "18px" })));
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText) pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    const second = lis(e)[1];
    expect(second.style.getPropertyValue("--marker-font-family")).toContain("Georgia");
    expect(second.style.getPropertyValue("--marker-font-size")).toBe("18px");
  });
  it("an empty item with the caret in it and no font pending stays plain", () => {
    const e = make(item({ type: "text", text: "plain" }));
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText) pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(lis(e)[1].style.getPropertyValue("--marker-font-family")).toBe("initial");
  });
  it("pending font applies only to the item the caret is in", () => {
    const e = make(item(styled("One", { fontFamily: "Georgia" })), item({ type: "text", text: "plain" }));
    let end = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === "One") end = p + n.nodeSize; });
    e.commands.setTextSelection(end);
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(lis(e)[2].style.getPropertyValue("--marker-font-family")).toBe("initial");
  });
});

describe("list marker font after Shift+Tab on an empty item", () => {
  const press = (e: Editor, key: string, shiftKey = false) =>
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })));
  it("an empty nested item keeps its pending font when Shift+Tab moves it out a level", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia", fontSize: "18px" })));
    let pos = 0;
    e.state.doc.descendants((n, p) => { if (n.isText) pos = p + n.nodeSize; });
    e.commands.setTextSelection(pos);
    press(e, "Enter"); // new empty item, font pending
    press(e, "Tab"); // nest it
    expect(lis(e)[1].style.getPropertyValue("--marker-font-family")).toContain("Georgia");
    press(e, "Tab", true); // back out a level
    const empty = lis(e).find((li) => li.textContent === "")!;
    expect(empty.style.getPropertyValue("--marker-font-family")).toContain("Georgia");
    expect(empty.style.getPropertyValue("--marker-font-size")).toBe("18px");
  });
});

describe("an empty item keeps its pending font when the caret leaves and comes back", () => {
  const press = (e: Editor, key: string) =>
    e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
  const family = (e: Editor): string => String(e.state.storedMarks?.find((m) => m.type.name === "textStyle")?.attrs.fontFamily ?? "");
  const emptyPos = (e: Editor): number => { let at = -1; e.state.doc.descendants((n, p) => { if (at < 0 && n.type.name === "paragraph" && n.content.size === 0) at = p + 1; }); return at; };
  const lastTextEnd = (e: Editor): number => { let at = 0; e.state.doc.descendants((n, p) => { if (n.isText) at = p + n.nodeSize; }); return at; };

  it("clicking out of an empty bullet and back in does not change the font", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia", fontSize: "18px" })));
    e.commands.setTextSelection(lastTextEnd(e));
    press(e, "Enter"); // new empty bullet, Georgia pending
    expect(family(e)).toContain("Georgia");
    e.commands.setTextSelection(3); // click into "Hello"
    expect(family(e)).not.toContain("Georgia");
    e.commands.setTextSelection(emptyPos(e)); // click back into the empty bullet
    expect(family(e)).toContain("Georgia");
    const li = lis(e).find((x) => x.textContent === "")!;
    expect(li.style.getPropertyValue("--marker-font-family")).toContain("Georgia");
  });
  it("a font picked on an empty bullet survives the same trip", () => {
    const e = make(item({ type: "text", text: "Hello" }));
    e.commands.setTextSelection(lastTextEnd(e));
    press(e, "Enter");
    e.chain().setFontFamily("Courier").run();
    e.commands.setTextSelection(3);
    e.commands.setTextSelection(emptyPos(e));
    expect(family(e)).toContain("Courier");
  });
  it("once text is typed there the remembered font is not applied to other empty bullets", () => {
    const e = make(item(styled("Hello", { fontFamily: "Georgia", fontSize: "18px" })));
    e.commands.setTextSelection(lastTextEnd(e));
    press(e, "Enter");
    e.commands.setTextSelection(3);
    e.commands.setTextSelection(emptyPos(e));
    e.view.dispatch(e.state.tr.insertText("x"));
    press(e, "Enter"); // a further empty bullet inherits from the typed text, as before
    expect(family(e)).toContain("Georgia");
  });
});
