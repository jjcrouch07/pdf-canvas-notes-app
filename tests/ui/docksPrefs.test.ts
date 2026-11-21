import { describe, expect, it } from "vitest";
import { loadHlLayout, saveHlLayout } from "../../src/ui/docks/prefs";

const mem = (init: Record<string, string> = {}) => { const m = { ...init }; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; }, m }; };

describe("highlight layout pref", () => {
  it("defaults to cards", () => expect(loadHlLayout(mem())).toBe("cards"));
  it("round trips", () => { const s = mem(); saveHlLayout(s, "compact"); expect(s.m["pdfnotes.hlLayout"]).toBe("compact"); expect(loadHlLayout(s)).toBe("compact"); });
  it("falls back on junk", () => expect(loadHlLayout(mem({ "pdfnotes.hlLayout": "wide" }))).toBe("cards"));
  it("survives a throwing store", () => {
    const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadHlLayout(bad)).toBe("cards");
    expect(() => saveHlLayout(bad, "compact")).not.toThrow();
  });
});
