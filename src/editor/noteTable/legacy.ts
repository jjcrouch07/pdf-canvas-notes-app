import type { JSONContent } from "@tiptap/core";

const STOCK = new Set(["table", "tableRow", "tableCell", "tableHeader"]);

/**
 * Notes saved before the custom table hold the stock `table` nodes, which the schema no longer has and would make the whole
 * note fail to load. This drops them (and their text) from saved JSON; a document left with no block gets an empty paragraph.
 */
export function dropStockTables(json: JSONContent): JSONContent {
  const walk = (n: JSONContent): JSONContent => {
    if (!n.content) return n;
    const content = n.content.filter((c) => !(c.type && STOCK.has(c.type))).map(walk);
    return { ...n, content: content.length === 0 && n.type === "doc" ? [{ type: "paragraph" }] : content };
  };
  return walk(json);
}
