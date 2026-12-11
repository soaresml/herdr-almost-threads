// Chat mode's log reader (reader.js): one byte range of a session log, whole lines only, with
// pasted pictures' data emptied out. Prints "<size> <from> <to>\n" and then the lines.
// node read.cjs <file> <tail|after|before> <a> <b> <most>
"use strict";
const fs = require("fs");

const [path, mode, a, b, most] = process.argv.slice(2);
const A = Number(a), B = Number(b), X = Number(most);
const fd = fs.openSync(path, "r");
const size = fs.fstatSync(fd).size;
let from, to;
if (mode === "tail") { to = size; from = Math.max(0, size - X); }
else if (mode === "after") { from = Math.min(A, size); to = Math.min(size, A + X); }
else { to = Math.min(B, size); from = Math.max(0, to - X); }
const buf = Buffer.alloc(Math.max(0, to - from));
if (buf.length) fs.readSync(fd, buf, 0, buf.length, from);
fs.closeSync(fd);
// Whole lines: drop a cut first line (reading back or from the end), a cut last one (reading on).
let s = 0, e = buf.length;
if (from > 0 && mode !== "after") { const i = buf.indexOf(10); s = i < 0 ? e : i + 1; }
if (mode === "after") { const j = buf.lastIndexOf(10); e = j < 0 ? 0 : j + 1; }
if (s > e) s = e;
const text = buf.slice(s, e).toString("utf8").replace(/"data":"[A-Za-z0-9+/=]{256,}"/g, '"data":""');
process.stdout.write(`${size} ${from + s} ${from + e}\n${text}`);
