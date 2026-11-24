import type { PDFDocumentProxy } from "pdfjs-dist";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { FindBar } from "../../src/ui/FindBar";

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const noPages = { numPages: 0 } as unknown as PDFDocumentProxy;

function mount(props: { initialSearch?: string; onSearchChange?: (q: string) => void }) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(h(FindBar, { pdf: noPages, page: 1, onClose: () => {}, onGoto: () => {}, onChange: () => {}, ...props })));
  const input = el.querySelector("input") as HTMLInputElement;
  return { input, unmount: () => { act(() => root.unmount()); el.remove(); } };
}

describe("FindBar search text", () => {
  it("starts with the given text and does not take focus", () => {
    const { input, unmount } = mount({ initialSearch: "photosynthesis" });
    expect(input.value).toBe("photosynthesis");
    expect(document.activeElement).not.toBe(input);
    unmount();
  });

  it("reports typed text", () => {
    const seen: string[] = [];
    const { input, unmount } = mount({ onSearchChange: (q) => seen.push(q) });
    expect(document.activeElement).toBe(input);
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "cell wall");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(seen).toEqual(["cell wall"]);
    unmount();
  });
});
