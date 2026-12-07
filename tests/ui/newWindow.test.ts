import { beforeEach, describe, expect, it, vi } from "vitest";

const made: Array<{ label: string; opts: Record<string, unknown> }> = [];
let outcome: "created" | "error" = "created";
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: class {
    constructor(label: string, opts: Record<string, unknown>) { made.push({ label, opts }); }
    once(event: string, cb: (e: { payload?: unknown }) => void) {
      if (event === `tauri://${outcome}`) queueMicrotask(() => cb({ payload: "no permission" }));
      return Promise.resolve(() => {});
    }
  },
}));

import { openNewWindow } from "../../src/ui/windows/newWindow";

beforeEach(() => { made.length = 0; outcome = "created"; });

describe("openNewWindow", () => {
  it("opens a window labelled win-… with the main window's size and title", async () => {
    await openNewWindow();
    expect(made).toHaveLength(1);
    expect(made[0].label).toMatch(/^win-\d+$/);
    expect(made[0].opts).toMatchObject({ url: "index.html", title: "PDF Notes", width: 1440, height: 900, minWidth: 1280, minHeight: 640 });
  });
  it("gives each window its own label", async () => {
    await openNewWindow();
    await new Promise((r) => setTimeout(r, 2));
    await openNewWindow();
    expect(made[0].label).not.toBe(made[1].label);
  });
  it("rejects with the reason when the window cannot be created", async () => {
    outcome = "error";
    await expect(openNewWindow()).rejects.toThrow("no permission");
  });
});
