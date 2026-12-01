import type { NotebookData } from "../../core/types";
import type { Tab } from "../../workspace/model";

/** A tab's label from the current data (so a rename shows at once); copies of a textbook read "Title (2)". */
export function tabTitle(tab: Tab, data: NotebookData): string {
  if (tab.kind === "note") return data.pages[tab.pageId]?.title ?? "Untitled";
  const title = data.books.find((b) => b.id === tab.bookId)?.title ?? "Textbook";
  return tab.copy > 1 ? `${title} (${tab.copy})` : title;
}

/** The stored name behind a tab (no copy suffix): what renaming starts from. */
export function tabBaseTitle(tab: Tab, data: NotebookData): string {
  if (tab.kind === "note") return data.pages[tab.pageId]?.title ?? "Untitled";
  return data.books.find((b) => b.id === tab.bookId)?.title ?? "Textbook";
}
