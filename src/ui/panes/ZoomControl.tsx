import { Minus, Plus } from "lucide-react";
import { formatZoom } from "../../layout/zoom";

interface Props {
  /** Names the pane for assistive tech: "PDF" or "notes". */
  label: string;
  value: number;
  onStep: (dir: 1 | -1) => void;
  onFit: () => void;
}

/** −, percentage, +, Fit: the zoom controls at the right end of a pane's bottom strip. */
export function ZoomControl({ label, value, onStep, onFit }: Props) {
  return (
    <span className="zoom-ctl" role="group" aria-label={`${label} zoom`}>
      <button type="button" onClick={() => onStep(-1)} aria-label={`Zoom ${label} out`}><Minus size={12} strokeWidth={2.5} /></button>
      <span className="zoom-val mono" aria-live="polite">{formatZoom(value)}</span>
      <button type="button" onClick={() => onStep(1)} aria-label={`Zoom ${label} in`}><Plus size={12} strokeWidth={2.5} /></button>
      <button type="button" className="zoom-fit" onClick={onFit} aria-label={`Fit ${label} zoom`}>Fit</button>
    </span>
  );
}
