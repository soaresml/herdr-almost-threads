import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutSize, frameOf } from "../threads/mods/terminal-chat/flow.js";
import { codePreview, codeRows } from "../threads/mods/terminal-chat/text.js";

test("An empty native TextView must not settle a padded bubble's height", () => {
  const sizes = new Map([["body", 0]]);
  assert.equal(layoutSize(40, sizes), null);
  sizes.set("body", 2010);
  assert.equal(layoutSize(2050, sizes), 2050);
  sizes.set("second", 0);
  assert.equal(layoutSize(2050, sizes), null);
  assert.equal(layoutSize(8, new Map()), 8);
});

test("Wrapping uses the full original code, including long coloured strings and CJK", () => {
  for (const line of ["const a = '" + "word_".repeat(200) + "END_A';", "一句話".repeat(60) + "END_B", "😀".repeat(200), ""]) {
    const rows = codeRows(line, "js", 42);
    assert.equal(rows.flat().map((r) => r.text).join(""), line);
    assert.ok(rows.every((row) => Array.from(row.map((r) => r.text).join("")).length <= 42));
    assert.ok(rows.every((row) => !row.some((r) => /[\uD800-\uDFFF]/u.test(r.text))));
  }
});

test("Only very large previews clip and continuation rows retain their indent", () => {
  const normal = codePreview("const abcdef = 3;\nfoo()", "js", 12);
  assert.deepEqual(normal.rows.map((x) => x.indent), [false, true, false]);
  assert.equal(normal.clipped, false);
  for (const line of ["🙂".repeat(50000), "1,".repeat(9000), "lines\n".repeat(81)]) {
    const preview = codePreview(line, "js", 80);
    assert.ok(preview.clipped);
    assert.ok(preview.rows.length <= 320);
    assert.ok(preview.rows.flatMap((r) => r.runs).length <= 4096);
  }
});

test("A fold can reverse from its displayed frame", () => {
  const [{h, o}] = frameOf([{from: 0, to: 500, fade: "in"}], 0.2);
  assert.deepEqual(frameOf([{from: h, to: 0, fade: "out", opacity: o}], 0)[0], {h, o});
});
