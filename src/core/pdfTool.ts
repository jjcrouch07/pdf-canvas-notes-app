import type { HlColor } from "./types";

export type PdfTool = "select" | "highlight";
export interface PdfToolState { tool: PdfTool; color: HlColor }
interface Change { state: PdfToolState; /** A selection made before the change is cleared, so it cannot be highlighted later in the wrong tool or colour. */ dropSelection: boolean }

export function chooseTool(s: PdfToolState, tool: PdfTool): Change {
  return { state: { ...s, tool }, dropSelection: tool !== s.tool };
}

/** A swatch sets the colour and switches to the Highlight tool in one step. */
export function chooseColor(_current: PdfToolState, color: HlColor): Change {
  return { state: { tool: "highlight", color }, dropSelection: true };
}

/** What selecting text in the PDF does: Highlight makes the highlight at once, Select shows the pop-up. */
export const selectionAction = (tool: PdfTool): "highlight" | "popup" => (tool === "highlight" ? "highlight" : "popup");
