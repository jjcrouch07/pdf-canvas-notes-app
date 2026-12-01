import type { HlColor } from "./types";

export type PdfTool = "select" | "highlight" | "textbox";
export interface PdfToolState { tool: PdfTool; color: HlColor }
interface Change { state: PdfToolState; /** A selection made before the change is cleared, so it cannot be highlighted later in the wrong tool or colour. */ dropSelection: boolean }

export function chooseTool(s: PdfToolState, tool: PdfTool): Change {
  return { state: { ...s, tool }, dropSelection: tool !== s.tool };
}

/** A swatch sets the colour and switches to the Highlight tool in one step, unless the Text box tool is on: it keeps that tool. */
export function chooseColor(current: PdfToolState, color: HlColor): Change {
  return { state: { tool: current.tool === "textbox" ? "textbox" : "highlight", color }, dropSelection: true };
}

/** What selecting text in the PDF does: Highlight makes the highlight at once, Select shows the pop-up, Text box ignores it. */
export const selectionAction = (tool: PdfTool): "highlight" | "popup" | "none" => (tool === "highlight" ? "highlight" : tool === "textbox" ? "none" : "popup");
