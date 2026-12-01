// @ts-nocheck -- uses Node built-ins and the repo has no @types/node (no new dependencies allowed).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadNotebook, type NotebookFs } from "../../src/core/notebook";

function diskFs(root: string): NotebookFs {
  const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : null);
  return {
    readText: async (p) => read(p),
    writeText: async (p, t) => writeFileSync(join(root, p), t),
    rename: async () => {},
  };
}

describe("makeLongNameNotebook", () => {
  it("writes a version 2 notebook that migrates with only the migration notice", async () => {
    const root = mkdtempSync(join(tmpdir(), "long-nb-"));
    const dir = join(root, "nb");
    try {
      const out = execFileSync("node", ["scripts/makeLongNameNotebook.mjs", dir], { encoding: "utf8" });
      expect(out.trim()).toBe(dir);
      expect(readdirSync(join(dir, "textbooks"))).toEqual([]);
      const { data, warnings, migrated } = await loadNotebook(diskFs(dir));
      expect(migrated).toBe(true);
      expect(warnings).toEqual(["Your notes were updated to the new format. The old file was kept as notes.v2.json.bak."]);
      expect(data.books).toHaveLength(2);
      expect(data.highlights).toHaveLength(3);
      expect(data.pages.p5.parentId).toBeUndefined();
      expect(data.order).toHaveLength(Object.keys(data.pages).length);
      expect(() => execFileSync("node", ["scripts/makeLongNameNotebook.mjs", dir], { stdio: "pipe" })).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
