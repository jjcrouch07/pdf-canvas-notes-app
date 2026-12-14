import type { Editor } from "@tiptap/core";
import {
  AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Baseline, BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Bold, Grid2x2, Highlighter, IndentDecrease, IndentIncrease, Italic, Link, List, ListOrdered,
  Minus, MessageSquare, PaintBucket, PanelBottom, PanelLeft, PanelRight, PanelTop, Pilcrow, SquarePen, Quote, Redo2, Ruler, SquareDashed, Strikethrough, Table, TableCellsMerge, TableCellsSplit, Tag, Trash2, Underline, Undo2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { defaultBoxPosition } from "../../editor/noteBox";
import { MARK_COLORS, TEXT_COLORS } from "../../editor/palette";
import type { ToolbarState } from "../../editor/toolbarState";
import { Modal } from "../Modal";
import { ColorMenu } from "./ColorMenu";

type Tab = "home" | "insert" | "view";

interface Props {
  editor: Editor | null;
  state: ToolbarState | undefined;
  /** No note is open. */
  disabled: boolean;
  ruler: boolean;
  onRuler: (on: boolean) => void;
  onZoomPreset: (z: number) => void;
  onInsertTag: () => void;
  onInsertQuote: () => void;
  /** There is selected text in the PDF to quote. */
  canQuote: boolean;
  /** Whether this pane receives clips, and how to make it so; null when there is no workspace around it. */
  clipTarget?: { isTarget: boolean; onSet: () => void } | null;
}

const FAMILIES = ["Atkinson Hyperlegible", "Georgia", "Arial", "Courier New"];
const SIZES = [10, 12, 14, 15, 18, 24];
const DEFAULT_FAMILY = FAMILIES[0];
/** Shown, not choosable, when the selection has several fonts or sizes: any real choice then differs from it and fires `change`. */
const MIXED = "__mixed";
const DEFAULT_SIZE = 15;

const icon = (n: ReactNode) => n;
const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the editor's selection when a ribbon button is pressed

function withScheme(url: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** Home, Insert and View, as in the mockup. Everything is driven by the editor and its ToolbarState. */
export function NotesRibbon({ editor, state, disabled, ruler, onRuler, onZoomPreset, onInsertTag, onInsertQuote, canQuote, clipTarget = null }: Props) {
  const [tab, setTab] = useState<Tab>("home");
  const [linkOpen, setLinkOpen] = useState(false);
  const run = (fn: (c: ReturnType<Editor["chain"]>) => void) => () => { if (editor) fn(editor.chain().focus()); };
  const off = disabled || !editor;

  const btn = (label: string, ic: ReactNode, onClick: () => void, pressed?: boolean, dis = off) => (
    <button type="button" className="btn ghost icon" aria-label={label} title={label} aria-pressed={pressed} onMouseDown={keep} onClick={onClick} disabled={dis}>{ic}</button>
  );

  const applyLink = (raw: string) => {
    setLinkOpen(false);
    if (!editor) return;
    const href = withScheme(raw);
    const c = editor.chain().focus();
    if (editor.state.selection.empty) c.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
    else c.extendMarkRange("link").setLink({ href }).run();
  };

  const font = state?.fontFamily ?? DEFAULT_FAMILY;
  const size = state?.fontSize ?? DEFAULT_SIZE;
  const cell = state?.cell;
  const ops = state?.cellOps;
  const ic = (C: typeof Bold) => <C size={15} strokeWidth={2.2} />;

  return (
    <>
      <div className="rtabs" role="tablist" aria-label="Ribbon tabs">
        {(["home", "insert", "view"] as const).map((t) => (
          <button key={t} type="button" className="rtab" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
        {clipTarget && (clipTarget.isTarget
          ? <span className="clip-chip on"><span className="dotc" aria-hidden />Clips go here</span>
          : <button type="button" className="clip-chip off" onClick={clipTarget.onSet}>Clip here</button>)}
      </div>

      {tab === "home" && (
        <div className="ribbon" role="toolbar" aria-label="Home">
          <div className="grp"><div className="rows"><div className="rrow">
            {btn("Undo", ic(Undo2), run((c) => c.undo().run()), undefined, off || !state?.canUndo)}
            {btn("Redo", ic(Redo2), run((c) => c.redo().run()), undefined, off || !state?.canRedo)}
          </div></div><div className="gl">Undo</div></div>

          <div className="grp"><div className="rows">
            <div className="rrow" style={{ gap: 4 }}>
              <select className="field" aria-label="Font" style={{ width: 150 }} value={state?.fontMixed ? MIXED : FAMILIES.includes(font) ? font : DEFAULT_FAMILY} disabled={off}
                onChange={(e) => { const v = e.target.value; if (editor) (v === DEFAULT_FAMILY ? editor.chain().focus().unsetFontFamily() : editor.chain().focus().setFontFamily(v)).run(); }}>
                {state?.fontMixed && <option value={MIXED} disabled>Mixed</option>}
                {FAMILIES.map((f) => <option key={f}>{f}</option>)}
              </select>
              <select className="field" aria-label="Font size" style={{ width: 58 }} value={state?.sizeMixed ? MIXED : SIZES.includes(size) ? size : DEFAULT_SIZE} disabled={off}
                onChange={(e) => { const v = Number(e.target.value); if (editor) (v === DEFAULT_SIZE ? editor.chain().focus().unsetFontSize() : editor.chain().focus().setFontSize(`${v}px`)).run(); }}>
                {state?.sizeMixed && <option value={MIXED} disabled>Mixed</option>}
                {SIZES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="rrow">
              {btn("Bold", ic(Bold), run((c) => c.toggleBold().run()), state?.bold)}
              {btn("Italic", ic(Italic), run((c) => c.toggleItalic().run()), state?.italic)}
              {btn("Underline", ic(Underline), run((c) => c.toggleUnderline().run()), state?.underline)}
              {btn("Strikethrough", ic(Strikethrough), run((c) => c.toggleStrike().run()), state?.strike)}
              <span className="sep" />
              <ColorMenu label="Highlight color" colors={MARK_COLORS} current={state?.highlightMixed ? null : state?.highlight ?? null} icon={ic(Highlighter)} disabled={off}
                onPick={(c) => { if (editor) (c ? editor.chain().focus().setHighlight({ color: c }) : editor.chain().focus().unsetHighlight()).run(); }} />
              <ColorMenu label="Text color" colors={TEXT_COLORS} current={state?.colorMixed ? null : state?.color ?? null} icon={ic(Baseline)} disabled={off}
                onPick={(c) => { if (editor) (c ? editor.chain().focus().setColor(c) : editor.chain().focus().unsetColor()).run(); }} />
            </div>
          </div><div className="gl">Font</div></div>

          <div className="grp"><div className="rows">
            <div className="rrow">
              {btn("Bullets", ic(List), run((c) => c.toggleBulletList().run()), state?.bullets)}
              {btn("Numbering", ic(ListOrdered), run((c) => c.toggleOrderedList().run()), state?.numbers)}
              {btn("Decrease indent", ic(IndentDecrease), run((c) => c.indentLess().run()))}
              {btn("Increase indent", ic(IndentIncrease), run((c) => c.indentMore().run()))}
            </div>
            <div className="rrow">
              {btn("Align left", ic(AlignLeft), run((c) => c.setTextAlign("left").run()), state?.align === "left")}
              {btn("Centre", ic(AlignCenter), run((c) => c.setTextAlign("center").run()), state?.align === "center")}
              {btn("Align right", ic(AlignRight), run((c) => c.setTextAlign("right").run()), state?.align === "right")}
            </div>
          </div><div className="gl">Paragraph</div></div>
        </div>
      )}

      {tab === "insert" && (
        <div className="ribbon" role="toolbar" aria-label="Insert">
          <div className="grp"><div className="rows"><div className="rrow">
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off} onClick={run((c) => c.insertNoteTable({ rows: 3, cols: 3 }).run())}><Table size={20} strokeWidth={2.2} />Table</button>
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off} onClick={run((c) => c.setHorizontalRule().run())}><Minus size={20} strokeWidth={2.2} />Divider</button>
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off} onClick={() => setLinkOpen(true)}><Link size={20} strokeWidth={2.2} />Link</button>
          </div></div><div className="gl">Insert</div></div>
          <div className="grp"><div className="rows"><div className="rrow">
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off || !!editor?.state.selection.empty} title={editor?.state.selection.empty ? "Select text to comment on" : "Comment on the selected text (Cmd+Option+M)"} onClick={run((c) => c.addComment().run())}><MessageSquare size={20} strokeWidth={2.2} />Comment</button>
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off} title="Add a text box you can drag and resize on the page" onClick={() => { if (editor) editor.chain().focus().insertNoteBox(defaultBoxPosition(editor)).run(); }}><SquarePen size={20} strokeWidth={2.2} />Text box</button>
          </div></div><div className="gl">Annotate</div></div>
          <div className="grp"><div className="rows"><div className="rrow">
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off} onClick={onInsertTag}><Tag size={20} strokeWidth={2.2} />Chapter tag</button>
            <button type="button" className="btn ghost bigbtn" onMouseDown={keep} disabled={off || !canQuote} title={canQuote ? undefined : "Select text in the PDF first"} onClick={onInsertQuote}><Quote size={20} strokeWidth={2.2} />Highlight quote</button>
          </div></div><div className="gl">Textbook</div></div>
          {state?.inTable && cell && (
            <div className="grp"><div className="rows">
              <div className="rrow">
                {btn("Cell align left", ic(AlignLeft), run((c) => c.setCellAlign("left").run()), cell.align === "left")}
                {btn("Cell centre", ic(AlignCenter), run((c) => c.setCellAlign("center").run()), cell.align === "center")}
                {btn("Cell align right", ic(AlignRight), run((c) => c.setCellAlign("right").run()), cell.align === "right")}
                <span className="sep" />
                {btn("Cell align top", ic(AlignVerticalJustifyStart), run((c) => c.setCellValign("top").run()), cell.valign === "top")}
                {btn("Cell align middle", ic(AlignVerticalJustifyCenter), run((c) => c.setCellValign("middle").run()), cell.valign === "middle")}
                {btn("Cell align bottom", ic(AlignVerticalJustifyEnd), run((c) => c.setCellValign("bottom").run()), cell.valign === "bottom")}
              </div>
              <div className="rrow">
                <ColorMenu label="Cell fill" colors={MARK_COLORS} current={cell.fillMixed ? null : cell.fill} icon={ic(PaintBucket)} disabled={off}
                  onPick={(c) => { if (editor) editor.chain().focus().setCellFill(c).run(); }} />
                <ColorMenu label="Highlight cells" colors={MARK_COLORS} current={null} icon={ic(Highlighter)} disabled={off}
                  onPick={(c) => { if (editor) editor.chain().focus().highlightCells(c).run(); }} />
                <span className="sep" />
                {btn("All borders", ic(Grid2x2), run((c) => c.setCellBorders({ t: true, r: true, b: true, l: true }).run()), cell.borders.t === true && cell.borders.r === true && cell.borders.b === true && cell.borders.l === true)}
                {btn("No borders", ic(SquareDashed), run((c) => c.setCellBorders({ t: false, r: false, b: false, l: false }).run()), cell.borders.t === false && cell.borders.r === false && cell.borders.b === false && cell.borders.l === false)}
                {btn("Top border", ic(PanelTop), run((c) => c.setCellBorders({ t: cell.borders.t !== true }).run()), cell.borders.t === true)}
                {btn("Right border", ic(PanelRight), run((c) => c.setCellBorders({ r: cell.borders.r !== true }).run()), cell.borders.r === true)}
                {btn("Bottom border", ic(PanelBottom), run((c) => c.setCellBorders({ b: cell.borders.b !== true }).run()), cell.borders.b === true)}
                {btn("Left border", ic(PanelLeft), run((c) => c.setCellBorders({ l: cell.borders.l !== true }).run()), cell.borders.l === true)}
              </div>
              <div className="rrow">
                {btn("Insert row above", ic(BetweenHorizontalStart), run((c) => c.insertRowAbove().run()))}
                {btn("Insert row below", ic(BetweenHorizontalEnd), run((c) => c.insertRowBelow().run()))}
                {btn("Delete row", ic(Trash2), run((c) => c.deleteRow().run()), undefined, off || !ops?.canDeleteRow)}
                <span className="sep" />
                {btn("Insert cell left", ic(BetweenVerticalStart), run((c) => c.insertCellLeft().run()))}
                {btn("Insert cell right", ic(BetweenVerticalEnd), run((c) => c.insertCellRight().run()))}
                {btn("Delete cell", ic(Trash2), run((c) => c.deleteCell().run()), undefined, off || !ops?.canDeleteCell)}
                <span className="sep" />
                {btn("Merge down", ic(TableCellsMerge), run((c) => c.mergeDown().run()), undefined, off || !ops?.canMergeDown)}
                {btn("Split merged", ic(TableCellsSplit), run((c) => c.splitSpan().run()), undefined, off || !ops?.canSplitSpan)}
                <select className="field" aria-label="Split cell into equal cells" title="Split the cell into equal cells" disabled={off} value=""
                  onChange={(e) => { const n = Number(e.target.value); if (editor && n >= 2) editor.chain().focus().splitCellEven(n).run(); }}>
                  <option value="">Split into N</option>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Split into {n}</option>)}
                </select>
                <span className="sep" />
                <button type="button" className="btn ghost" onMouseDown={keep} onClick={run((c) => c.deleteNoteTable().run())}>Delete table</button>
              </div>
            </div><div className="gl">Table</div></div>
          )}
        </div>
      )}

      {tab === "view" && (
        <div className="ribbon" role="toolbar" aria-label="View">
          <div className="grp"><div className="rows"><div className="rrow">
            <button type="button" className="btn ghost bigbtn" aria-pressed={ruler} onClick={() => onRuler(!ruler)}>{icon(<Ruler size={20} strokeWidth={2.2} />)}Ruler</button>
            <button type="button" className="btn ghost bigbtn" aria-pressed={!!state?.showSpaces} disabled={off} onMouseDown={keep} onClick={run((c) => c.toggleShowSpaces().run())}><Pilcrow size={20} strokeWidth={2.2} />Show spaces</button>
          </div></div><div className="gl">Show</div></div>
          <div className="grp"><div className="rows"><div className="rrow">
            {[0.8, 1, 1.25].map((z) => <button key={z} type="button" className="btn ghost" onClick={() => onZoomPreset(z)}>{Math.round(z * 100)}%</button>)}
          </div></div><div className="gl">Notes zoom</div></div>
        </div>
      )}

      {linkOpen && <Modal title="Add link" confirmLabel="Add link" input={{ label: "Web address", placeholder: "example.com" }} onConfirm={applyLink} onCancel={() => setLinkOpen(false)} />}
    </>
  );
}
