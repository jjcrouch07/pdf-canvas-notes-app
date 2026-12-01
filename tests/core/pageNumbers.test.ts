import { describe, expect, it } from "vitest";
import { filePageOf, offsetFrom, pageFromLabel, pageLabel, printedPage } from "../../src/core/pageNumbers";

describe("pageLabel", () => {
  it("prints the page number the book shows once an offset is set", () => {
    expect(pageLabel(13, { labels: null, offset: 12 })).toBe("1");
  });
  it("shows front matter in lowercase roman, counted by file page", () => {
    expect(pageLabel(5, { labels: null, offset: 12 })).toBe("v");
  });
  it("uses the PDF's own page labels when no offset is set", () => {
    expect(pageLabel(3, { labels: ["i", "ii", "1", "2"], offset: null })).toBe("1");
  });
  it("falls back to the file page with no labels and no offset", () => {
    expect(pageLabel(3, { labels: null, offset: null })).toBe("3");
  });
  it("falls back to the file page when a label is missing", () => {
    expect(pageLabel(2, { labels: ["i", null], offset: null })).toBe("2");
  });
  it("lets a manual offset win over PDF labels", () => {
    expect(pageLabel(3, { labels: ["i", "ii", "1", "2"], offset: 1 })).toBe("2");
  });
});

describe("offset math", () => {
  it("computes the offset that makes a file page print as a number", () => {
    expect(offsetFrom(13, 1)).toBe(12);
  });
  it("converts file to printed and back", () => {
    expect(printedPage(13, 12)).toBe(1);
    expect(filePageOf(1, 12)).toBe(13);
  });
  it("never returns a file page below 1", () => {
    expect(filePageOf(-20, 12)).toBe(1);
  });
});

describe("pageFromLabel", () => {
  const off = { labels: null, offset: 12 };
  it("turns a printed number into the file page, using the offset", () => {
    expect(pageFromLabel("1", 300, off)).toBe(13);
    expect(pageFromLabel(" 448 ", 649, { labels: null, offset: 15 })).toBe(463);
  });
  it("finds a front-matter page by its roman label", () => {
    expect(pageFromLabel("v", 300, off)).toBe(5);
    expect(pageFromLabel("V", 300, off)).toBe(5);
  });
  it.each(["", "0", "-1", "abc", "4.5", "289"])("answers null for %j (no such printed page)", (text) => {
    expect(pageFromLabel(text, 300, off)).toBeNull();
  });
  it("matches the PDF's own labels when no offset is set", () => {
    const src = { labels: ["i", "ii", "1", "2"], offset: null };
    expect(pageFromLabel("ii", 4, src)).toBe(2);
    expect(pageFromLabel("2", 4, src)).toBe(4);
    expect(pageFromLabel("3", 4, src)).toBeNull();
  });
  it("reads a plain number as the file page when the PDF has no labels and no offset is set", () => {
    expect(pageFromLabel("7", 20, { labels: null, offset: null })).toBe(7);
    expect(pageFromLabel("21", 20, { labels: null, offset: null })).toBeNull();
  });
});
