#!/usr/bin/env node
// Writes a version 2 notebook full of long names, so opening it in the app exercises the
// version 2 -> 3 migration and shows how both docks wrap long text.
// Usage: node scripts/makeLongNameNotebook.mjs <output-folder>
import { mkdirSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: node scripts/makeLongNameNotebook.mjs <output-folder>");
  process.exit(1);
}
const dir = resolve(arg);
if (existsSync(dir) && readdirSync(dir).length > 0) {
  console.error(`Refusing to write into a folder that is not empty: ${dir}`);
  process.exit(1);
}

const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const page = (id, title, text = "") => ({ id, title, created: 1700000000000, doc: doc(text) });

const sectionA = "Week 4 lecture notes on membrane transport, ion channels and the sodium pump";
const sectionB = "Revision for the second midterm: signalling cascades and second messengers";
const unbroken = "Supercalifragilisticexpialidocious".repeat(6).slice(0, 200);
const textbookA = "Molecular Biology of the Cell: A Very Long Edition Title With Subtitle, Volume Two, Revised and Expanded";
const textbookB = "An Introduction to Physical Chemistry for the Life Sciences and Related Disciplines, Student Edition";

const pages = {
  p1: page("p1", "Diffusion and osmosis", "Passive transport."),
  p2: page("p2", "Active transport", "Pumps use ATP."),
  p3: page("p3", unbroken, "A note whose title has no break points."),
  p4: page("p4", "A page that no section lists", "Orphan page."),
  p6: page("p6", "", "A note the user left with an empty title."),
  p5: page("p5", "Shared page listed in two sections", "Appears under both sections."),
};
const notes = {
  version: 2,
  books: [
    { id: "b1", file: "molecular-biology-of-the-cell.pdf", title: textbookA, pageOffset: null, manualEntries: [] },
    { id: "b2", file: "physical-chemistry-life-sciences.pdf", title: textbookB, pageOffset: null, manualEntries: [] },
  ],
  sections: [
    { id: "s1", title: sectionA, pageIds: ["p1", "p2", "p5", "p6"] },
    { id: "s2", title: sectionB, pageIds: ["p3", "p5"] },
    { id: "s3", title: "A section with no pages in it at all", pageIds: [] },
  ],
  pages,
};

const rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.02 };
const longQuote = "The plasma membrane is a selectively permeable barrier, and the movement of ions across it, driven by concentration and electrical gradients, underlies nerve signalling, muscle contraction and nutrient uptake, so a change in the permeability of one channel type can alter the behaviour of the whole cell dramatically. ".slice(0, 300);
const url = ("https://example.org/" + "a-very-long-path-segment-with-no-spaces/".repeat(4)).slice(0, 120);
const annotations = {
  version: 2,
  highlights: [
    { id: "h1", bookId: "b1", page: 3, text: longQuote, rects: [rect], created: 1700000000001, color: "yellow" },
    { id: "h2", bookId: "b1", page: 5, text: url, rects: [rect], created: 1700000000002, color: "teal" },
    { id: "h3", bookId: "b2", page: 7, text: "cristae", rects: [rect], created: 1700000000003, color: "pink" },
  ],
};

mkdirSync(join(dir, "textbooks"), { recursive: true });
writeFileSync(join(dir, "notes.json"), JSON.stringify(notes, null, 2));
writeFileSync(join(dir, "annotations.json"), JSON.stringify(annotations, null, 2));
console.log(dir);
