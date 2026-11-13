import { describe, expect, it } from "vitest";
import { parsePageInput } from "../../src/core/pageInput";

describe("parsePageInput", () => {
  it.each([["47", 47], [" 47 ", 47], ["1", 1], ["612", 612]])("reads %j as page %i", (text, n) => expect(parsePageInput(text, 612)).toBe(n));
  it.each(["", "0", "613", "4.5", "abc", "-3", "1e2", "  ", "12 3"])("ignores %j", (text) => expect(parsePageInput(text, 612)).toBeNull());
});
