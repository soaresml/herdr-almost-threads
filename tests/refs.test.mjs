// Tests for threads/shared/refs.js (no Herdr needed): node tests/refs.test.mjs
import { extractRefs, resolvePath, rootsIn } from "../threads/shared/refs.js";

let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
}
const files = (text) => extractRefs(text).filter((r) => r.kind === "file").map((r) => r.path + (r.line ? `:${r.line}` : "") + (r.endLine ? `-${r.endLine}` : "")).sort();

// Files
check("relative with line", files("Updated src/routes/orders.ts:42 today"), ["src/routes/orders.ts:42"]);
check("backslash path", files(String.raw`index in src\db\schema.sql:10.`), [String.raw`src\db\schema.sql:10`]);
check("line range", files("see a/b.js:120-140"), ["a/b.js:120-140"]);
check("line and column is not a range", files("./install.ps1:12:5"), ["./install.ps1:12"]);
check("#L anchor", files("main.go#L7"), ["main.go:7"]);
check("Chinese names", files("設計稿.md:3，另見 docs/設計.md"), ["docs/設計.md", "設計稿.md:3"]);
check("inside a tool call", files("● Update(src/renderer/App.tsx)"), ["src/renderer/App.tsx"]);
check("absolute Windows", files("C:/Users/x/a.md and C:\\Users\\x\\b.md"), ["C:/Users/x/a.md", "C:\\Users\\x\\b.md"]);
check("any extension", files("pic.jpg and bin.zip and doc.pdf"), ["bin.zip", "doc.pdf", "pic.jpg"]);
check("bare script names", files("run deploy.sh now, then Dockerfile.dev"), ["Dockerfile.dev", "deploy.sh"]);
check("no versions or e.g.", files("e.g. v0.1.15 and 1.2.3"), []);
check("not inside a URL", files("https://github.com/acme/x/blob/main/a.ts"), []);

// Well-known names without an extension
check("Dockerfile, folder, line", files("see Dockerfile and docker/Dockerfile:3"), ["Dockerfile", "docker/Dockerfile:3"]);
check("dotfiles and LICENSE", files("edited .gitignore, kept LICENSE"), [".gitignore", "LICENSE"]);
check("a word is not a file", files("the license is MIT"), []);
check(".env variants", files("read .env.local and .env"), [".env", ".env.local"]);

// Other kinds
const kinds = (text) => extractRefs(text).map((r) => r.kind === "url" ? r.url : r.kind === "pr" ? `${r.issue ? "issue" : "pr"}#${r.number}` : r.kind === "address" ? r.address : null).filter(Boolean);
check("url trimmed", kinds("⧉ https://claude.ai/artifact/abc)"), ["https://claude.ai/artifact/abc"]);
check("PR and issue", kinds("draft PR #131, issue #12").sort(), ["issue#12", "pr#131"]);
check("addresses need a digit", kinds("asked t5s and the team"), ["t5s"]);

// Newest (lowest) first
check("order", files("old/a.js\nnew/b.js"), ["new/b.js", "old/a.js"].sort());
check("order kept", extractRefs("old/a.js\nnew/b.js").map((r) => r.path), ["new/b.js", "old/a.js"]);

// resolvePath
check("resolve relative", resolvePath("../a/./b.js", String.raw`C:\Code\proj`, "C:/Users/x"), "C:/Code/a/b.js");
check("resolve home", resolvePath("~/a.md", "", String.raw`C:\Users\x`), "C:/Users/x/a.md");
check("resolve absolute", resolvePath("D:\\w\\c.ts", "C:/x", "C:/Users/x"), "D:/w/c.ts");

// rootsIn: folders the output works in, most mentioned first
check("roots", rootsIn("cd /c/Users/x/Code/proj && ls\nEdit C:\\Users\\x\\Code\\proj\\src\\a.ts", "C:/Users/x", 1),
  ["C:/Users/x/Code/proj", "C:/Users/x/Code", "C:/Users/x/Code/proj/src"]);

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exitCode = failed ? 1 : 0;
