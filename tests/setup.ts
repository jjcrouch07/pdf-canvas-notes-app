// jsdom has no layout. ProseMirror's scrollIntoView calls getClientRects on elements and ranges,
// which otherwise surfaces as unhandled errors (and a non-zero exit) after the tests pass.
const noRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
if (typeof Range !== "undefined" && !Range.prototype.getClientRects) Range.prototype.getClientRects = noRects;
if (typeof Range !== "undefined" && !Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => new DOMRect();
if (typeof Text !== "undefined" && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
  (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = noRects;
}
