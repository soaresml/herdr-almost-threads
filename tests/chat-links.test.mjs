import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainMd } from "../threads/mods/terminal-chat/rich.js";
import { buildTimeline } from "../threads/mods/terminal-chat/providers/claude/parse.js";
import { checkFileBatch, pathKey, withFileRows, userFileLinks, fileLinks, resolveFile, standaloneOpen } from "../threads/mods/terminal-chat/file-links.js";

const local = { platform: "windows", home: "C:/Users/a" };
const project = { root: "C:/repo", paths: [] };
const item = (md, fileContext = project, key = "md|msg") => ({ kind: "md", key, md, r: { fileContext } });
const index = new Map();
const history = () => Array.from({ length: 520 }, (_, i) => item(`[log](./${i}.txt)`, project, `md|${i}`));
const first = withFileRows(history(), index, 40, local);
assert.equal(index.size, 40);
assert.equal(first.length, 520); // Nothing clickable until the lookup completes.
assert.equal(first.at(-1).md, "log");
let probes = 0;
const found = async () => { probes++; return true; };
await checkFileBatch(first.flatMap((r) => r.links ?? []).reverse(), found);
assert.equal(probes, 8);
const second = withFileRows(history(), index, 40, local);
assert.equal(second.at(-1).file.path, "C:/repo/519.txt");
assert.equal(second.length, 528);
const edited = history();
edited[519].md = "[edit](docs/next.md)";
const edit = withFileRows(edited, index, 40, local).at(-1);
assert.equal(edit.md, "edit");
assert.ok(edit.links);
await checkFileBatch([edit.links], found);
assert.equal(withFileRows(edited, index, 0, local).at(-1).file.path, "C:/repo/docs/next.md");
for (let i = 0; i < 13; i++) withFileRows(history(), index, 40, local);
assert.equal(index.size, 520);
while ([...index.values()].some((hit) => hit.pending)) {
  await checkFileBatch([...index.values()].filter((hit) => hit.pending), found);
}
assert.equal(withFileRows(history(), index, 0, local).length, 1040);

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

// Use the actual turn builder, including successes, errors, multiple tools and folded groups.
const bot = "C:\\Users\\a\\.herdr-claude-bot\\bots\\project-agent";
const ask = (cwd) => ({ type: "user", cwd, message: { content: "Check the changes" } });
const reply = (text) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });
const tool = (id, name, file_path, error = false) => [
  { type: "assistant", message: { content: [{ type: "tool_use", id, name, input: { file_path } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error: error, content: error ? "User rejected" : "ok" }] } },
];
const ops = [
  ...tool("a", "Read", "C:\\OverTranslate\\docs\\issue.md"),
  ...tool("b", "Edit", "c:/overtranslate/docs/ISSUE.md"),
  ...tool("c", "Write", "D:/Other/implement/02/review.md"),
  ...tool("d", "MultiEdit", "/d/OverTranslate/implement/01/review.md"),
  ...tool("e", "Read", "D:/Other/docs/issue.md", true),
  ...tool("f", "Bash", "D:/DoNotTrust/issue.md"),
  tool("g", "Edit", "D:/Pending/issue.md")[0],
];
const text = "issue.md implement/01/review.md:12-14 review.md not-reviewed.md";
const { rows } = buildTimeline([ask(bot), ...ops, reply(text), ask(bot), reply(text)], { cwd: "C:/repo" });
const [one, two] = rows.filter((r) => r.kind === "reply");
const checked = [];
const verify = async (md, context, host = local, check = async (path) => { checked.push(path); return true; }) => {
  const cache = new Map();
  const render = () => withFileRows([item(md, context)], cache, 1, host);
  const initial = render();
  assert.equal(initial.length, 1);
  if (initial[0].links) await checkFileBatch([initial[0].links], check);
  return render();
};
const filesOf = (list) => list.slice(1).map((x) => x.file.path);
const confirmed = await verify(text, one.fileContext);
assert.deepEqual(filesOf(confirmed), ["C:/OverTranslate/docs/issue.md", "D:/OverTranslate/implement/01/review.md"]);
assert.deepEqual(checked, filesOf(confirmed)); // Even a same-named file in the bot folder is never probed.
assert.equal(confirmed[2].file.folder, "OverTranslate / implement / 01");
assert.equal(confirmed[2].file.line, 12);
assert.equal(confirmed[2].file.endLine, 14);
assert.deepEqual(filesOf(await verify(text, two.fileContext)), []); // A new turn inherits no paths.
assert.deepEqual(filesOf(await verify("01/review.md 1/review.md", one.fileContext)), ["D:/OverTranslate/implement/01/review.md"]);
assert.deepEqual(filesOf(await verify("issue.md", { root: "C:/repo", paths: ["C:/repo/issue.md", "D:/Other/issue.md"] })), []);
assert.deepEqual(filesOf(await verify("issue.md", { root: "C:/repo", paths: ["D:/Other/new.md"] })), []);
assert.deepEqual(filesOf(await verify("issue.md", { root: "C:/repo", paths: ["D:/Other/issue.md"] }, local, async (p) => p === "C:/repo/issue.md")), []);
assert.deepEqual(filesOf(await verify("README.md ./src/a.js ../notes.md ~/log.txt", project)), ["C:/repo/README.md", "C:/repo/src/a.js", "C:/notes.md", "C:/Users/a/log.txt"]);
assert.deepEqual(filesOf(await verify("issue.md C:/docs/issue.md ./issue.md:3", { root: null, paths: ["C:/docs/issue.md"] })), ["C:/docs/issue.md", "C:/docs/issue.md"]);
assert.deepEqual(filesOf(await verify("[issue.md](D:/chosen/real.md)", one.fileContext)), ["D:/chosen/real.md"]);
const missing = await verify("[Review](implement/01/review.md#L7) and plain.md", project, local, async () => false);
assert.deepEqual(filesOf(missing), []);
assert.equal(missing[0].md, "Review (implement/01/review.md:7) and plain.md");
assert.deepEqual(filesOf(await verify("issue.md [abs](C:/foo.md)", one.fileContext, null)), []);
assert.deepEqual(filesOf(await verify("secret.md", project, local, async () => { throw Error("no access"); })), []);
assert.deepEqual(filesOf(await verify("issue.md ISSUE.md C:/file.md", { root: null, paths: ["/work/issue.md"] }, { platform: "linux", home: "/home/a" })), ["/work/issue.md"]);

const singleTurn = (tools, cwd = "C:/repo") => buildTimeline([ask(cwd), ...tools, reply("issue.md")]).rows.at(-1).fileContext;
for (const group of [tool("failed", "Read", "D:/other/issue.md", true), tool("delegated", "Agent", ""), [tool("busy", "Edit", "D:/other/issue.md")[0]]]) {
  assert.deepEqual(filesOf(await verify("issue.md", singleTurn(group))), []);
}
const fromProject = singleTurn([], "C:/work/Repo");
const fromBot = singleTurn([], bot);
assert.deepEqual(filesOf(await verify("issue.md", fromBot)), []);
assert.equal((await verify("issue.md", fromProject))[1].file.folder, "Repo");
const userIndex = new Map();
const userRows = () => withFileRows([{ key: "user|1", kind: "user", r: { text: "issue.md", fileContext: one.fileContext } }], userIndex, 1, local);
await checkFileBatch([userRows()[0].links], found);
assert.deepEqual(filesOf(userRows()), ["C:/OverTranslate/docs/issue.md"]);
const beforeRemote = probes;
assert.deepEqual(filesOf(await verify("issue.md", one.fileContext, null, found)), []);
assert.equal(probes, beforeRemote);
assert.equal((await verify("x.md [guide](./x.md)", fromBot))[0].md, "x.md guide (./x.md)");
assert.equal((await verify("[guide][doc]\n\n[doc]: docs/x.md", fromBot))[0].md, "guide (docs/x.md)");
const reloaded = new Map();
const before = withFileRows([item("issue.md", fromProject)], reloaded, 1, local);
await checkFileBatch([before[0].links], found);
const originalKey = withFileRows([item("issue.md", fromProject)], reloaded, 1, local)[1].key;
const after = withFileRows([item("issue.md", one.fileContext)], reloaded, 1, local);
await checkFileBatch([after[0].links], found);
assert.notEqual(originalKey, withFileRows([item("issue.md", one.fileContext)], reloaded, 1, local)[1].key);

// Same text, different evidence on the next read. A late check for the old location cannot win.
const evolving = new Map();
const render = (ctx) => withFileRows([item("issue.md", ctx)], evolving, 1, local);
const pendingOld = render(project)[0].links, pendingNew = render(one.fileContext)[0].links;
await checkFileBatch([pendingNew], found);
await checkFileBatch([pendingOld], found);
assert.equal(render(one.fileContext)[1].file.path, confirmed[1].file.path);
assert.equal(render({ ...one.fileContext, paths: [...one.fileContext.paths, "D:/Other/issue.md"] }).length, 1);

// Exercise the actual click route without invoking a real file manager, shell or network.
const source = readFileSync(new URL("../threads/mods/terminal-chat/open-link.js", import.meta.url), "utf8");
const calls = [], view = { addr: "t1", sess: { cwd: "C:/repo" }, fileIndex: new Map(), currentTarget: () => () => true };
let panel = true, pending, lists = 0;
const host = {
  exec: async (...args) => { calls.push(args); return { code: 0 }; }, exists: async (p) => !p.endsWith("missing.md"),
  readdir: async () => {
    lists++;
    return ["a b.js", "out.html", "review.md", "folder.md"].map((name) => ({ name, isDirectory: () => name === "folder.md" }));
  },
  layout: () => ({}), window: () => ({ platform: "windows" }),
  findNode: (_, id) => panel ? { id, content: { mod: "threads-files" } } : null,
  notify: (n) => calls.push(n.title), run: (...args) => calls.push(args), setShared: (...args) => calls.push(args),
  pathKey, resolveFile, standaloneOpen,
};
const cx = { spawn: (f) => { pending = f(); }, notify: () => {} };
const { open, fileProbe } = new Function(...Object.keys(host), source.replace(/^import .*$/gm, "").replaceAll("export function", "function") + "\nreturn {open: openChatFile, fileProbe};")(...Object.values(host));
const probe = fileProbe();
assert.deepEqual(await Promise.all(["out.html", "folder.md", "missing.md"].map((p) => probe("C:/tmp/" + p))), [true, false, false]);
assert.equal(lists, 1);
open(confirmed[2].file, view, cx);
assert.equal(calls.length, 0);
await pending;
assert.equal(calls[0][0], "threads.file");
assert.equal(calls[0][1].path, "D:/OverTranslate/implement/01/review.md");
assert.equal(calls[0][1].line, 12);
assert.equal(calls[0][1].endLine, 14);
assert.deepEqual(calls.slice(1), [["layout.select", { stack: "panel-body", child: "files" }], ["layout.show", { id: "panel" }]]);
calls.length = 0;
for (const path of ["file:///C:/bad.exe", "javascript:alert(1)", "foo:0", "https://example.com", "src/a b.js"]) open({ path }, view, cx);
assert.deepEqual(calls, Array(5).fill("Could not open file"));
calls.length = 0;
view.fileIndex.set("gone", { files: [{ path: "C:/repo/missing.md" }] });
open({ path: "C:/repo/missing.md" }, view, cx);
await pending;
assert.equal(view.fileIndex.has("gone"), false);
assert.deepEqual(calls, ["Could not open file"]);
calls.length = 0;
open(confirmed[2].file, view, cx);
view.sess = { cwd: "C:/another" };
await pending;
assert.deepEqual(calls, []);
panel = false;
open(md.files[0], view, cx);
await pending;
assert.deepEqual(calls.pop(), ["explorer.exe", ["C:\\My Files\\out.html"]]);
open({ path: "C:/repo/missing.md" }, view, cx);
await pending;
assert.equal(calls.pop(), "Could not open file");
open(md.files[0], { ...view, addr: "remote/t1" }, cx);
assert.equal(calls.pop(), "Could not open file");
console.log("chat file links passed");
