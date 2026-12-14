import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainMd } from "../threads/mods/terminal-chat/rich.js";
import { withFileRows, userFileLinks, fileLinks, resolveFile, standaloneOpen } from "../threads/mods/terminal-chat/file-links.js";

const index = new Map();
const history = () => Array.from({ length: 520 }, (_, i) => ({ kind: "md", key: `md|${i}`, md: `[log](./${i}.txt)` }));
const first = withFileRows(history(), index, 40);
assert.equal(index.size, 40);
assert.equal(first.at(-1).file.path, "./519.txt");
assert.equal(first.at(-2).md, "log");
assert.equal(withFileRows(history(), index, 40).length, 600);
const edited = history();
edited[519].md = "[edit](docs/next.md)";
assert.equal(withFileRows(edited, index, 40).at(-1).file.path, "docs/next.md");
for (let i = 0; i < 13; i++) withFileRows(history(), index, 40);
assert.equal(index.size, 520);
assert.equal(withFileRows(history(), index, 0).length, 1040);

const paths = (s) => fileLinks(s).files.map((f) => f.path);
const pair = fileLinks("看 C:\\Users\\王\\報告.html，然後 C:/docs/README.md。");
assert.deepEqual(pair.files.map((f) => f.path), ["C:/Users/王/報告.html", "C:/docs/README.md"]);
assert.equal(pair.markdown, "看 C:\\Users\\王\\報告.html，然後 C:/docs/README.md。");
assert.deepEqual(paths('See "D:\\My Files\\end (1).html" and `./src/test.js:55`.'), ["D:/My Files/end (1).html", "./src/test.js"]);
const md = fileLinks("[Report](<C:\\My Files\\out.html>) + [code](src/a%20b.js#L13-L17) + [docs](https://example.com/a.html)");
assert.equal(md.markdown, "Report + code + [docs](https://example.com/a.html)");
assert.deepEqual(md.files, [{ path: "C:/My Files/out.html", line: null, endLine: null }, { path: "src/a b.js", line: 13, endLine: 17 }]);
assert.deepEqual(paths("[檔案](C:/notes/a (b).md) and [他](../pic.png \"image\")"), ["C:/notes/a (b).md", "../pic.png"]);
assert.deepEqual(paths("[local](file:///C:/Demo%20A/file.md)"), ["C:/Demo A/file.md"]);
assert.deepEqual(paths("README.md, ./docs/a.md, `index.html`, ~/notes/file.md, /tmp/control.js"), ["README.md", "./docs/a.md", "index.html", "~/notes/file.md", "/tmp/control.js"]);
assert.deepEqual(paths("See https://abc.org/path/x.md or www.abc.org/a.md. `foo(a.js)` [web](https://abc.org/z.js)"), []);
assert.deepEqual(paths("![alt](./preview.png) \n```sh\ncat test.md\n```"), []);
assert.deepEqual(paths("[x](javascript:alert(1)) [z](file://server/share/a.md) [r](//example.test/a.md) [s](data:text/javascript,x.md)"), []);
assert.deepEqual(paths("[a](C:/ok.md%00.exe) [b](C:/bad:file.md) [c](file:///%2Fserver/z.md)"), []);
assert.deepEqual(paths("\\\\server\\x.md C:bad.txt `\\\\?\\D:\\a.md`"), []);
assert.deepEqual(fileLinks("src/one.js:42:3").files, [{ path: "src/one.js", line: 42, endLine: null }]);
assert.deepEqual(paths("Read [here](./x.md) or x.md and also ./x.md."), ["./x.md"]);
assert.equal(resolveFile("../note.md", "C:\\repo\\sub", ""), "C:/repo/note.md");
assert.equal(resolveFile("docs/a.md", "", ""), null);
assert.equal(resolveFile("~/note.md", "", "C:\\Users\\a"), "C:/Users/a/note.md");
assert.equal(resolveFile("C:/../note.md", "D:/Sub", ""), "C:/note.md");
assert.equal(resolveFile("//example.com/a.md", "C:/dir", ""), null);
assert.equal(resolveFile("a.js", "/work", ""), "/work/a.js");
assert.equal(resolveFile("/c/Work/report.html", "C:/project", "C:/Users/a"), "C:/Work/report.html");
assert.equal(resolveFile("/c/Work/report.html", "/home/user", "/home/user"), "/c/Work/report.html");
assert.equal(resolveFile("/tmp/a.md", "C:/work", ""), null);
assert.deepEqual(standaloneOpen("C:/A & B/notes.html", "windows"), ["explorer.exe", ["C:\\A & B\\notes.html"]]);
assert.deepEqual(standaloneOpen("C:/work/start.bat", "windows"), ["explorer.exe", ["/select,", "C:\\work\\start.bat"]]);
assert.deepEqual(standaloneOpen("/tmp/file.sh", "linux"), ["xdg-open", ["/tmp"]]);
assert.deepEqual(paths("file:///C:/A/a%20b.md"), ["C:/A/a b.md"]);
assert.deepEqual(paths("Check C:\\My Folder\\a b.md and C:/demo folder/new file.html."), ["C:/My Folder/a b.md", "C:/demo folder/new file.html"]);
assert.deepEqual(paths("See [web](https://example.org/a.md) and [guide](docs/page.md#usage)."), ["docs/page.md"]);
assert.deepEqual(paths("README.md and [other](<D:/docs/new.md>)"), ["README.md", "D:/docs/new.md"]);
assert.deepEqual(paths("Node.js www.example.com 0.0.1. There is no file here."), []);
assert.deepEqual(paths("..\\docs\\foo.txt. C:/src/_file_one.md#L24-L29"), ["../docs/foo.txt", "C:/src/_file_one.md"]);
assert.deepEqual(paths("Use /help, /compact, or send a message. https://openai.com/test.js"), []);
assert.deepEqual(paths("C:/a.md and D:/b.md"), ["C:/a.md", "D:/b.md"]);
assert.deepEqual(paths("Set C:\\foo.md, next C:/work/main.js:11 and file://server/doc.md"), ["C:/foo.md", "C:/work/main.js"]);
assert.deepEqual(paths("A.md [guide](javascript:alert(1)) [other](#foo.md)"), ["A.md"]);
assert.equal(resolveFile("C:/Windows/NUL.txt", "", ""), null);
assert.equal(resolveFile("C:/notes.md:evil.exe", "", ""), null);
assert.deepEqual(paths("Read C:/work/src/tools.spec.ts:71 and C:/foo/bar.tar.gz"), ["C:/work/src/tools.spec.ts", "C:/foo/bar.tar.gz"]);

const message = "   # A & B\n\n**bold** C:\\Users\\me\\report.md\n- A\n[Doc](./notes.html)";
const typed = userFileLinks(message);
assert.equal(typed.markdown, plainMd(message));
assert.deepEqual(typed.files.map((f) => f.path), ["C:/Users/me/report.md", "./notes.html"]);
assert.equal(userFileLinks("See https://example.com/a?b=c&d=e").markdown, "See https://example.com/a?b=c&d=e");
assert.equal(userFileLinks("C:/app.md and `test.md`.").markdown, plainMd("C:/app.md and `test.md`."));
assert.equal(userFileLinks("A & B").markdown, "A \\& B");
assert.equal(fileLinks("A & B").markdown, "A & B");

assert.equal(fileLinks("[see][doc]\n\n[doc]: ./guide.md").markdown, "see");
assert.equal(fileLinks("[see][doc]\n\n[doc]: https://example.org/readme.md").files.length, 0);
assert.deepEqual(paths("https://a.com/file.md，C:/docs/guide.md"), ["C:/docs/guide.md"]);
assert.deepEqual(paths("ftp://server/docs/a.md"), []);

assert.equal(fileLinks("[README.md][doc]\n\n[doc]: C:/docs/file.md").markdown, "README.md");

assert.deepEqual(paths("cfg.user_name = x | v2.0.0 10.0.1 v3.0.rc 2.1.1.beta.ts Node.js"), []);
assert.deepEqual(paths('{"version":"1.2.3","default":"config.json"}'), ["config.json"]);
assert.deepEqual(paths("config.js = true · module.exports · user.name · foo.md()"), []);
assert.deepEqual(paths("Check @src/app.js:42 and \`./src/app.js:42\`"), ["src/app.js"]);
assert.equal(fileLinks("**[README](C:/app/README.md)**, [manual](https://example.org/help).").markdown, "**README**, [manual](https://example.org/help).");
assert.deepEqual(paths("src/alpha.ts src/alpha.ts:11 src/alpha.ts:12"), ["src/alpha.ts", "src/alpha.ts", "src/alpha.ts"]);
assert.deepEqual(paths("[README][ref]\n\n[ref]: C:/docs/file.md"), ["C:/docs/file.md"]);
assert.deepEqual(paths("What about *readme.md*?"), ["readme.md"]);

assert.deepEqual(paths("Extensions .md, .html, *.txt and src/*.js are examples."), []);
assert.deepEqual(paths("@C:/work/a.md and @.\\notes\\changelog.md"), ["C:/work/a.md", "./notes/changelog.md"]);
assert.deepEqual(paths("Read \`logs/output.json\` or check /log. Version 0.1.8."), ["logs/output.json"]);
assert.deepEqual(paths("The module name is @my-scope/utils, not a version 1.2.0."), []);
assert.deepEqual(paths("foo.json() and foo.js = true, --file=example.md"), []);
assert.equal(fileLinks("Read [here](C:/docs/a.md).  \n").markdown, "Read here.  \n");
assert.deepEqual(paths("[label](./docs/file.md) ./docs/file.md docs/file.md"), ["./docs/file.md"]);
assert.deepEqual(paths("[local page](C:/docs/demo.html) [URL](https://elsewhere.test/site.md)"), ["C:/docs/demo.html"]);
assert.equal(fileLinks("See [manual](https://example.org/docs.html) and [report](./report.md)").markdown, "See [manual](https://example.org/docs.html) and report");

assert.deepEqual(paths("[site](www.example.com) [report](example.org/report.html) downloads.example.net/file.md"), []);
assert.deepEqual(paths("[multi](<D:/A B/顯示 1.md>) [another](./src/index.ts:5)"), ["D:/A B/顯示 1.md", "./src/index.ts"]);
assert.equal(fileLinks("[site](www.example.com)").markdown, "[site](www.example.com)");

// Exercise the actual click route without invoking a real file manager, shell or network.
const source = readFileSync(new URL("../threads/mods/terminal-chat/open-link.js", import.meta.url), "utf8");
const calls = [], view = { addr: "t1", sess: { cwd: "C:/repo" } };
let panel = true, pending;
const host = {
  exec: async (...args) => { calls.push(args); return { code: 0 }; }, exists: async (p) => !p.endsWith("missing.md"),
  layout: () => ({}), home: () => "C:/Users/a", window: () => ({ platform: "windows" }),
  findNode: (_, id) => panel ? { id, content: { mod: "threads-files" } } : null,
  notify: (n) => calls.push(n.title), run: (...args) => calls.push(args), setShared: (...args) => calls.push(args),
  resolveFile, standaloneOpen,
};
const cx = { spawn: (f) => { pending = f(); } };
const open = new Function(...Object.keys(host), source.replace(/^import .*$/gm, "").replace("export function", "function") + "\nreturn openChatFile;")(...Object.values(host));
open(md.files[1], view, cx);
assert.equal(calls[0][0], "threads.file");
assert.equal(calls[0][1].path, "C:/repo/src/a b.js");
assert.equal(calls[0][1].line, 13);
assert.equal(calls[0][1].endLine, 17);
assert.deepEqual(calls.slice(1), [["layout.select", { stack: "panel-body", child: "files" }], ["layout.show", { id: "panel" }]]);
calls.length = 0;
for (const path of ["file:///C:/bad.exe", "javascript:alert(1)", "foo:0", "https://example.com"]) open({ path }, view, cx);
assert.deepEqual(calls, Array(4).fill("Could not open file"));
panel = false;
open(md.files[0], view, cx);
await pending;
assert.deepEqual(calls.pop(), ["explorer.exe", ["C:\\My Files\\out.html"]]);
open({ path: "missing.md" }, view, cx);
await pending;
assert.equal(calls.pop(), "Could not open file");
open(md.files[0], { ...view, addr: "remote/t1" }, cx);
assert.equal(calls.pop(), "Could not open file");
console.log("chat file links passed");
