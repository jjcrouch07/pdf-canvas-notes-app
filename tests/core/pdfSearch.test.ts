import { describe, expect, it } from "vitest";
import { findAll, pageStrings, pageText, pickStart, searchPdf, type SearchHit } from "../../src/core/pdfSearch";

const PAGES: string[][] = [
  ["Photosynthesis makes sugar.", "The Calvin cycle runs in the stroma."],
  ["Light reactions make ATP (and NADPH)."],
  ["The calvin cycle again, then the Calvin cycle once more.", "Array[0] and a.*b appear here."],
];

function fakePdf() {
  const reads: number[] = [];
  return {
    reads,
    pdf: {
      numPages: PAGES.length,
      getPage: async (n: number) => { reads.push(n); return { getTextContent: async () => ({ items: PAGES[n - 1].map((str) => ({ str })) }) }; },
    },
  };
}
async function run(query: string, abortAfter?: number): Promise<{ hits: SearchHit[]; reads: number[] }> {
  const { pdf, reads } = fakePdf();
  const ac = new AbortController();
  const hits: SearchHit[] = [];
  await searchPdf(pdf, query, { signal: ac.signal, onHit: (h) => { hits.push(h); if (abortAfter !== undefined && hits.length >= abortAfter) ac.abort(); } });
  return { hits, reads };
}

describe("searchPdf", () => {
  it("finds hits on the right pages, in order", async () => {
    expect((await run("calvin")).hits).toEqual([{ page: 1, index: 0 }, { page: 3, index: 0 }, { page: 3, index: 1 }]);
  });
  it("matches regardless of case", async () => expect((await run("PHOTOSYNTHESIS")).hits).toEqual([{ page: 1, index: 0 }]));
  it("reports nothing for an empty or whitespace-only query, without reading a page", async () => {
    for (const q of ["", "   "]) { const r = await run(q); expect(r.hits).toEqual([]); expect(r.reads).toEqual([]); }
  });
  it("treats ( [ and .* as plain text", async () => {
    expect((await run("(")).hits).toEqual([{ page: 2, index: 0 }]);
    expect((await run("[")).hits).toEqual([{ page: 3, index: 0 }]);
    expect((await run(".*")).hits).toEqual([{ page: 3, index: 0 }]);
  });
  it("stops reading pages once aborted and reports no more hits", async () => {
    const r = await run("calvin", 1);
    expect(r.hits).toHaveLength(1);
    expect(r.reads).toEqual([1]);
  });
  it("reports nothing for text that is not there", async () => expect((await run("zzz")).hits).toEqual([]));
});

describe("text helpers", () => {
  it("findAll gives non-overlapping start offsets", () => {
    expect(findAll("a b a", "a")).toEqual([0, 4]);
    expect(findAll("aaaa", "aa")).toEqual([0, 2]);
  });
  it("findAll ignores an empty query", () => expect(findAll("abc", "")).toEqual([]));
  it("pageStrings keeps empty strings so offsets agree with the text layer, and skips items with no text", () => {
    const strs = pageStrings([{ str: "a" }, { str: "" }, {}, { str: "b" }]);
    expect(strs).toEqual(["a", "", "b"]);
    expect(pageText(strs)).toBe("a  b");
  });
});

describe("pickStart", () => {
  const hits: SearchHit[] = [{ page: 2, index: 0 }, { page: 5, index: 0 }, { page: 5, index: 1 }, { page: 9, index: 0 }];
  it("picks the first hit on or after the reader's page", () => {
    expect(pickStart(hits, 5, false)).toBe(1);
    expect(pickStart(hits, 6, false)).toBe(3);
  });
  it("waits while hits may still arrive, then wraps to the first hit at the end", () => {
    expect(pickStart(hits, 10, false)).toBe(-1);
    expect(pickStart(hits, 10, true)).toBe(0);
  });
  it("reports nothing for no hits", () => {
    expect(pickStart([], 1, true)).toBe(-1);
  });
});
