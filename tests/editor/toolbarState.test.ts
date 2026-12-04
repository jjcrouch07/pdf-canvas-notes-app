import { Editor, type JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "../../src/editor/extensions";
import { toolbarState } from "../../src/editor/toolbarState";

const make = () => new Editor({ extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "two words" }] }] } });

describe("toolbarState", () => {
  it("reads a live editor", () => {
    const e = make();
    expect(toolbarState(e)).toMatchObject({ bold: false, style: "p", words: 2 });
    e.destroy();
  });
  it("reads strikethrough and undo state", () => {
    const e = make();
    expect(toolbarState(e)).toMatchObject({ strike: false, canUndo: false, canRedo: false });
    e.commands.selectAll();
    e.commands.toggleStrike();
    expect(toolbarState(e)).toMatchObject({ strike: true, canUndo: true });
    e.destroy();
  });
  it("treats a missing editor as empty", () => {
    expect(toolbarState(null)).toMatchObject({ style: "p", words: 0 });
  });
  it("does not throw on a destroyed editor (TipTap keeps handing the old one to selectors)", () => {
    const e = make();
    e.destroy();
    expect(() => toolbarState(e)).not.toThrow();
    expect(toolbarState(e).words).toBe(0);
  });

  describe("fontMixed (the picker must not claim one font for a selection that has several)", () => {
    const styled = (text: string, fontFamily: string): JSONContent => ({ type: "text", text, marks: [{ type: "textStyle", attrs: { fontFamily } }] });
    const para = (...content: JSONContent[]) => new Editor({ extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", content }] } });
    it("is true when the selection spans two fonts", () => {
      const e = para(styled("aa ", "Georgia"), styled("bb", "Arial"));
      e.commands.selectAll();
      expect(toolbarState(e).fontMixed).toBe(true);
      e.destroy();
    });
    it("is true when part of the selection has no font set", () => {
      const e = para(styled("aa ", "Georgia"), { type: "text", text: "bb" });
      e.commands.selectAll();
      expect(toolbarState(e).fontMixed).toBe(true);
      e.destroy();
    });
    it("is false for one font, plain text, or a caret", () => {
      const one = para(styled("aa bb", "Georgia"));
      one.commands.selectAll();
      expect(toolbarState(one).fontMixed).toBe(false);
      one.destroy();
      const plain = make();
      plain.commands.selectAll();
      expect(toolbarState(plain).fontMixed).toBe(false);
      plain.destroy();
      const mixed = para(styled("aa ", "Georgia"), styled("bb", "Arial"));
      mixed.commands.setTextSelection(2);
      expect(toolbarState(mixed).fontMixed).toBe(false);
      mixed.destroy();
    });
    it("is false for no editor", () => {
      expect(toolbarState(null).fontMixed).toBe(false);
    });
    it("choosing a font for a mixed selection applies it to all of it, then it is no longer mixed", () => {
      const e = para(styled("aa ", "Georgia"), styled("bb", "Arial"), { type: "text", text: " cc" });
      e.commands.selectAll();
      e.chain().setFontFamily("Georgia").run();
      expect(toolbarState(e).fontMixed).toBe(false);
      expect(toolbarState(e).fontFamily).toBe("Georgia");
      e.commands.selectAll();
      e.chain().unsetFontFamily().run();
      expect(toolbarState(e).fontMixed).toBe(false);
      expect(toolbarState(e).fontFamily).toBeNull();
      e.destroy();
    });
  });

  describe("sizeMixed and colorMixed (same rule as fontMixed)", () => {
    const tx = (text: string, attrs: Record<string, string>): JSONContent => ({ type: "text", text, marks: [{ type: "textStyle", attrs }] });
    const para = (...content: JSONContent[]) => new Editor({ extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", content }] } });
    it("sizeMixed is true for two sizes or sized plus plain, false for one size or a caret", () => {
      const two = para(tx("aa ", { fontSize: "18px" }), tx("bb", { fontSize: "24px" }));
      two.commands.selectAll();
      expect(toolbarState(two).sizeMixed).toBe(true);
      const withPlain = para(tx("aa ", { fontSize: "18px" }), { type: "text", text: "bb" });
      withPlain.commands.selectAll();
      expect(toolbarState(withPlain).sizeMixed).toBe(true);
      const one = para(tx("aa bb", { fontSize: "18px" }));
      one.commands.selectAll();
      expect(toolbarState(one).sizeMixed).toBe(false);
      two.commands.setTextSelection(2);
      expect(toolbarState(two).sizeMixed).toBe(false);
      [two, withPlain, one].forEach((e) => e.destroy());
    });
    it("colorMixed is true for two colours or coloured plus plain, false for one colour or a caret", () => {
      const two = para(tx("aa ", { color: "#c00000" }), tx("bb", { color: "#0000c0" }));
      two.commands.selectAll();
      expect(toolbarState(two).colorMixed).toBe(true);
      const withPlain = para(tx("aa ", { color: "#c00000" }), { type: "text", text: "bb" });
      withPlain.commands.selectAll();
      expect(toolbarState(withPlain).colorMixed).toBe(true);
      const one = para(tx("aa bb", { color: "#c00000" }));
      one.commands.selectAll();
      expect(toolbarState(one).colorMixed).toBe(false);
      two.commands.setTextSelection(2);
      expect(toolbarState(two).colorMixed).toBe(false);
      [two, withPlain, one].forEach((e) => e.destroy());
    });
    it("a font mix does not make size or colour mixed", () => {
      const e = para(tx("aa ", { fontFamily: "Georgia" }), tx("bb", { fontFamily: "Arial" }));
      e.commands.selectAll();
      expect(toolbarState(e)).toMatchObject({ fontMixed: true, sizeMixed: false, colorMixed: false });
      e.destroy();
    });
    it("choosing a size for a mixed selection applies it to all of it", () => {
      const e = para(tx("aa ", { fontSize: "18px" }), tx("bb", { fontSize: "24px" }));
      e.commands.selectAll();
      e.chain().setFontSize("18px").run();
      expect(toolbarState(e)).toMatchObject({ sizeMixed: false, fontSize: 18 });
      e.destroy();
    });
    it("no editor is not mixed", () => {
      expect(toolbarState(null)).toMatchObject({ sizeMixed: false, colorMixed: false });
    });
  });

  describe("highlight (the menu must show the highlight at the caret, and not claim one for a mixed selection)", () => {
    const hl = (text: string, color: string): JSONContent => ({ type: "text", text, marks: [{ type: "highlight", attrs: { color } }] });
    const para = (...content: JSONContent[]) => new Editor({ extensions: noteExtensions(), content: { type: "doc", content: [{ type: "paragraph", content }] } });
    it("reports the highlight color at the caret and across a uniform selection", () => {
      const e = para(hl("aa bb", "#ffe066"));
      e.commands.setTextSelection(2);
      expect(toolbarState(e)).toMatchObject({ highlight: "#ffe066", highlightMixed: false });
      e.commands.selectAll();
      expect(toolbarState(e)).toMatchObject({ highlight: "#ffe066", highlightMixed: false });
      e.destroy();
    });
    it("has no highlight on plain text", () => {
      const e = make();
      e.commands.selectAll();
      expect(toolbarState(e)).toMatchObject({ highlight: null, highlightMixed: false });
      e.destroy();
    });
    it("is mixed for two highlight colors or highlighted plus plain text", () => {
      const two = para(hl("aa ", "#ffe066"), hl("bb", "#b2f2bb"));
      two.commands.selectAll();
      expect(toolbarState(two).highlightMixed).toBe(true);
      const withPlain = para(hl("aa ", "#ffe066"), { type: "text", text: "bb" });
      withPlain.commands.selectAll();
      expect(toolbarState(withPlain).highlightMixed).toBe(true);
      two.destroy(); withPlain.destroy();
    });
    it("a highlight mix does not make text color mixed, and no editor is not mixed", () => {
      const e = para(hl("aa ", "#ffe066"), hl("bb", "#b2f2bb"));
      e.commands.selectAll();
      expect(toolbarState(e)).toMatchObject({ highlightMixed: true, colorMixed: false });
      e.destroy();
      expect(toolbarState(null)).toMatchObject({ highlight: null, highlightMixed: false });
    });
    it("picking a highlight for a mixed selection applies it to all of it", () => {
      const e = para(hl("aa ", "#ffe066"), { type: "text", text: "bb" });
      e.commands.selectAll();
      e.chain().setHighlight({ color: "#b2f2bb" }).run();
      expect(toolbarState(e)).toMatchObject({ highlight: "#b2f2bb", highlightMixed: false });
      e.destroy();
    });
  });
});
