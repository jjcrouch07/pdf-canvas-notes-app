import { describe, expect, it } from "vitest";
import { chooseColor, chooseTool, selectionAction } from "../../src/core/pdfTool";

describe("PDF tool state", () => {
  it("choosing a swatch switches to Highlight in that colour and drops a selection made before the switch", () => {
    const r = chooseColor({ tool: "select", color: "yellow" }, "pink");
    expect(r.state).toEqual({ tool: "highlight", color: "pink" });
    expect(r.dropSelection).toBe(true);
  });
  it("switching tool drops a pending selection; choosing the tool already in use does not", () => {
    expect(chooseTool({ tool: "select", color: "teal" }, "highlight")).toEqual({ state: { tool: "highlight", color: "teal" }, dropSelection: true });
    expect(chooseTool({ tool: "highlight", color: "teal" }, "highlight").dropSelection).toBe(false);
  });
  it("a selection highlights at once with the Highlight tool and shows the pop-up with Select", () => {
    expect(selectionAction("highlight")).toBe("highlight");
    expect(selectionAction("select")).toBe("popup");
  });
  it("the Text box tool ignores text selections", () => {
    expect(selectionAction("textbox")).toBe("none");
  });
  it("choosing the Text box tool drops a pending selection", () => {
    expect(chooseTool({ tool: "select", color: "teal" }, "textbox")).toEqual({ state: { tool: "textbox", color: "teal" }, dropSelection: true });
  });
  it("a swatch picked while the Text box tool is on sets the colour and keeps the tool", () => {
    expect(chooseColor({ tool: "textbox", color: "yellow" }, "pink").state).toEqual({ tool: "textbox", color: "pink" });
  });
});
