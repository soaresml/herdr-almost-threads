// Reading a Claude Code session log a piece at a time. A log can pass 100 MB, and Herdr can only
// read a whole file (readTextFile stops at 1 MiB), so a small helper program reads a byte range:
// node, else Python, else PowerShell on Windows (found once, at the first read). It returns whole
// lines only, with pasted images' data emptied out (the chat shows a chip for them). The view
// keeps where the loaded part starts and ends, reads only what was added at the end, and reads
// earlier parts when the person scrolls up.
import { exec, readTextFile, writeTextFile, appHome, home, window } from "herdr";
import { readdir } from "fs/promises";
import { projectSlug, parseLines } from "./parse.js";

const CHUNK = 1 << 20;          // 1 MiB a read
const MOST = 6 << 20;           // a single line longer than this is skipped (exec output stops at 8 MiB)
const IMAGES = '"data":"[A-Za-z0-9+/=]{256,}"';

const NODE = `const fs=require('fs');const[p,m,a,b,x]=process.argv.slice(1);const A=+a,B=+b,X=+x;const fd=fs.openSync(p,'r');const size=fs.fstatSync(fd).size;let from,to;if(m==='tail'){to=size;from=Math.max(0,size-X)}else if(m==='after'){from=Math.min(A,size);to=Math.min(size,A+X)}else{to=Math.min(B,size);from=Math.max(0,to-X)}const buf=Buffer.alloc(Math.max(0,to-from));if(buf.length)fs.readSync(fd,buf,0,buf.length,from);let s=0,e=buf.length;if(from>0&&m!=='after'){const i=buf.indexOf(10);s=i<0?e:i+1}if(m==='after'){const j=buf.lastIndexOf(10);e=j<0?0:j+1}if(s>e)s=e;process.stdout.write(size+' '+(from+s)+' '+(from+e)+'\\n'+buf.slice(s,e).toString('utf8').replace(/${IMAGES}/g,'"data":""'))`;

const PY = `import sys,os,re
p,m,a,b,x=sys.argv[1:];a=int(a);b=int(b);x=int(x)
f=open(p,'rb');size=os.fstat(f.fileno()).st_size
if m=='tail':
  to=size;fr=max(0,size-x)
elif m=='after':
  fr=min(a,size);to=min(size,a+x)
else:
  to=min(b,size);fr=max(0,to-x)
f.seek(fr);buf=f.read(max(0,to-fr));s=0;e=len(buf)
if fr>0 and m!='after':
  i=buf.find(b'\\n');s=e if i<0 else i+1
if m=='after':
  j=buf.rfind(b'\\n');e=0 if j<0 else j+1
if s>e: s=e
out=re.sub(rb'${IMAGES}',b'"data":""',buf[s:e])
sys.stdout.buffer.write(('%d %d %d\\n'%(size,fr+s,fr+e)).encode()+out)`;

const PS = `param($p,$m,[long]$a,[long]$b,[long]$x)
$f=[IO.File]::Open($p,'Open','Read','ReadWrite,Delete'); $size=$f.Length
if($m -eq 'tail'){$to=$size;$fr=[Math]::Max(0,$size-$x)}elseif($m -eq 'after'){$fr=[Math]::Min($a,$size);$to=[Math]::Min($size,$a+$x)}else{$to=[Math]::Min($b,$size);$fr=[Math]::Max(0,$to-$x)}
$n=[int][Math]::Max(0,$to-$fr);$buf=New-Object byte[] $n;[void]$f.Seek($fr,'Begin');$r=0;while($r -lt $n){$k=$f.Read($buf,$r,$n-$r);if($k -le 0){break};$r+=$k};$f.Close()
$s=0;$e=$r
if($fr -gt 0 -and $m -ne 'after'){$i=if($r -gt 0){[Array]::IndexOf($buf,[byte]10,0,$r)}else{-1};if($i -lt 0){$s=$e}else{$s=$i+1}}
if($m -eq 'after'){$j=if($r -gt 0){[Array]::LastIndexOf($buf,[byte]10,$r-1,$r)}else{-1};if($j -lt 0){$e=0}else{$e=$j+1}}
if($s -gt $e){$s=$e}
$t=[Text.Encoding]::UTF8.GetString($buf,$s,$e-$s)
$t=[regex]::Replace($t,'${IMAGES}','"data":""')
[Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
[Console]::Out.Write("$size $($fr+$s) $($fr+$e)` + "`n" + `"+$t)`;

// Found once and kept; only a found helper is kept: a search still running when the mod reloads
// belongs to the stopped build and never ends, and this module can outlive that build.
let tool = null;          // { name, run(args) }

async function works(cmd, args, want = "ok") {
  try { const r = await exec(cmd, args, { timeout: 8000 }); return r.code === 0 && r.stdout.trim() === want; } catch { return false; }
}

/** The helper to read with, found once: node, python3, python, then PowerShell on Windows. */
async function helper() {
  if (tool) return tool;
  return (async () => {
    if (await works("node", ["-e", "process.stdout.write('ok')"])) return (tool = { name: "node", run: (a) => exec("node", ["-e", NODE, ...a], { timeout: 20000 }) });
    for (const py of ["python3", "python"]) {
      if (await works(py, ["-c", "print('ok')"])) return (tool = { name: py, run: (a) => exec(py, ["-c", PY, ...a], { timeout: 20000 }) });
    }
    if (window()?.platform === "windows") {
      const dir = `${appHome()}/data/threads-chat`;
      const file = `${dir}/read.ps1`;
      const old = await readTextFile(file);
      if (old !== PS) {
        await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", `New-Item -ItemType Directory -Force -Path '${dir.replace(/'/g, "''")}' | Out-Null`]).catch(() => null);
        await writeTextFile(file, PS, old).catch(() => null);
      }
      return (tool = { name: "powershell", run: (a) => exec("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file, ...a], { timeout: 20000 }) });
    }
    return { name: null, run: async () => ({ code: 1, stdout: "", stderr: "no helper" }) };
  })();
}

/** One range read: { size, from, to, records } (from/to: the bytes of the whole lines read). */
async function readRange(path, mode, a, b) {
  const h = await helper();
  for (let max = CHUNK; max <= MOST; max *= 2) {
    const r = await h.run([path, mode, String(a), String(b), String(max)]).catch(() => null);
    if (r?.code !== 0) return null;
    const nl = r.stdout.indexOf("\n");
    const [size, from, to] = r.stdout.slice(0, nl).trim().split(" ").map(Number);
    if (!Number.isFinite(size)) return null;
    // A part with no whole line (one long line): read more, unless there is nothing more.
    const atEdge = mode === "after" ? to > from || a + max >= size : to > from || (mode === "tail" ? size <= max : b <= max);
    if (atEdge || max * 2 > MOST) return { size, from, to, records: parseLines(r.stdout.slice(nl + 1)) };
  }
  return null;
}

/** Where a running Claude Code keeps its session: ~/.claude/sessions/<pid>.json names it.
 *  `known`: the session found last time; while the file still names it, nothing else is read. */
export async function findSession(pid, known = null) {
  if (!pid) return null;
  const root = `${home()}/.claude`;
  const text = await readTextFile(`${root}/sessions/${pid}.json`).catch(() => null);
  let s = null;
  try { s = text ? JSON.parse(text) : null; } catch { s = null; }
  if (!s?.sessionId) return null;
  if (known?.path && known.id === s.sessionId) return known;
  const dir = `${root}/projects/${projectSlug(s.cwd)}`;
  let path = `${dir}/${s.sessionId}.jsonl`;
  let names = await readdir(dir).catch(() => null);
  if (!names?.includes(`${s.sessionId}.jsonl`)) {
    // Not under its starting folder's name: look through the projects once.
    path = null;
    for (const d of (await readdir(`${root}/projects`).catch(() => [])) ?? []) {
      names = await readdir(`${root}/projects/${d}`).catch(() => null);
      if (names?.includes(`${s.sessionId}.jsonl`)) { path = `${root}/projects/${d}/${s.sessionId}.jsonl`; break; }
    }
  }
  return { id: s.sessionId, cwd: s.cwd ?? null, name: s.name ?? null, path, dir: path ? path.slice(0, path.lastIndexOf("/")) : dir };
}

/** One session's log as loaded so far. */
export class Log {
  constructor(path) {
    this.path = path;
    this.records = [];
    this.start = null;    // byte where the loaded part starts (0: the whole log is in)
    this.end = null;      // byte after its last whole line
    this.size = 0;
    this.busy = false;
  }

  /** The last part of the log, the first time. */
  async open() {
    const r = await readRange(this.path, "tail", 0, 0);
    if (!r) return false;
    Object.assign(this, { records: r.records, start: r.from, end: r.to, size: r.size });
    return true;
  }

  /** What was added since the last read; true when something was. */
  async more() {
    if (this.end == null) return this.open();
    const r = await readRange(this.path, "after", this.end, 0);
    if (!r) return false;
    // A smaller file is a new one (rewritten): start over.
    if (r.size < this.end) return this.open();
    this.size = r.size;
    if (r.to <= this.end) return false;
    this.records.push(...r.records);
    this.end = r.to;
    return true;
  }

  /** The part before what is loaded; the number of records added at the front. */
  async older() {
    if (!this.start) return 0;
    const r = await readRange(this.path, "before", 0, this.start);
    if (!r) return 0;
    this.records.unshift(...r.records);
    this.start = r.from;
    return r.records.length;
  }
}

export const helperName = () => tool?.name ?? null;
