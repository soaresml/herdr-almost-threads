# Chat mode's status line relay (usage.js), for a computer without node: the same as
# usage-relay.cjs. python usage-relay.py <folder> [--quiet] | --config-dir
import json, os, re, sys, time

args = sys.argv[1:]
if args and args[0] == "--config-dir":
    sys.stdout.write(os.environ.get("CLAUDE_CONFIG_DIR", ""))
    sys.exit(0)
folder = args[0] if args else ""
data = sys.stdin.buffer.read()
if "--quiet" not in args[1:]:
    sys.stdout.buffer.write(data)
    sys.stdout.flush()
try:
    j = json.loads(data.decode("utf-8"))
    sid = re.sub(r"[^A-Za-z0-9_-]", "", str(j.get("session_id") or ""))
    if sid and folder:
        cw = j.get("context_window") or None
        keep = {"at": int(time.time() * 1000), "session_id": sid, "rate_limits": j.get("rate_limits"),
                "context_window": {"context_window_size": cw.get("context_window_size"), "used_percentage": cw.get("used_percentage")} if cw else None,
                "model": {"id": (j.get("model") or {}).get("id")} if j.get("model") else None}
        os.makedirs(folder, exist_ok=True)
        f = os.path.join(folder, sid + ".json")
        tmp = "%s.%d.tmp" % (f, os.getpid())
        with open(tmp, "w", encoding="utf-8") as h:
            json.dump(keep, h)
        os.replace(tmp, f)
except Exception:
    pass
