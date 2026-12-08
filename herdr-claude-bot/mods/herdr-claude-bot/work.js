// The work command a bot keeps its work items with (`sh ~/.herdr-claude-bot/bots/<id>/.claude/work`),
// written to each bot's .claude/work at each start. The files stay what they were (core.js `parseWork`
// reads them, and one a bot edits by hand still works); the command only writes them right: a number
// no other conversation takes, a status the mod knows, a Question with needs_you, a Result with done.
// It also writes down which conversation made each item (.claude/work-made.txt, read by the mod) and
// every change (.claude/work-log.tsv). POSIX sh and awk, which Claude Code needs anyway (Git Bash on
// Windows). Texts come on stdin, so quotes, backslashes, lines and any language pass as they are.
// No "${" or backtick below: this is a JS template.
export const WORK_SH = String.raw`# work: keeps this bot's work items in work/ (from the herdr-claude-bot mod, rewritten at each start).
export LC_ALL=C
d=$(cd "$(dirname "$0")/.." && pwd) || exit 1
W=$d/work
C=$d/.claude
cmd="sh ~/.herdr-claude-bot/bots/$(basename "$d")/.claude/work"
usage="Usage: $cmd new|set|list (a text given as - is read from stdin: - <<'EOF')
  new \"<title>\" --project <folder> [--worker <name>] [--task <text>]   prints its file
  set <id> [working|waiting|needs_you|done|canceled] [--for <what it waits for>] [--ask <what the person decides>] [--result <text to add>] [--worker <name>]
  list   the open ones"
die() { printf 'work: %s\n' "$1" >&2; exit 2; }

# Who calls: its terminal, and the session it holds (the session hook's latest, else Claude's).
term=$HC_TERMINAL_ID
sess=
[ -n "$term" ] && [ -f "$C/sessions.txt" ] && sess=$(awk -F'\t' -v t="$term" '$1 == t { s = $2 } END { print s }' "$C/sessions.txt" | tr -d '\r')
[ -n "$sess" ] || sess=$CLAUDE_CODE_SESSION_ID

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
flat() { printf '%s' "$1" | tr '\t\r\n' '   '; }
logit() { printf '%s\t%s\t%s\t%s\t%s\n' "$(now)" "$term" "$sess" "$1" "$(flat "$2")" >> "$C/work-log.tsv"; }
# Which conversation made an item: the first to write it, kept.
madeby() {
  [ -n "$term$sess" ] || return 0
  awk -F'\t' -v f="$1" '$1 == f { found = 1 } END { exit !found }' "$C/work-made.txt" 2>/dev/null ||
    printf '%s\t%s\t%s\t%s\n' "$1" "$term" "$sess" "$(now)" >> "$C/work-made.txt"
}

# One writer at a time, across conversations.
lock() {
  n=0
  until mkdir "$C/work.lock" 2>/dev/null; do
    n=$((n + 1))
    [ "$n" = 30 ] && find "$C" -maxdepth 1 -name work.lock -mmin +1 -exec rmdir {} \; 2>/dev/null
    [ "$n" -gt 100 ] && die "work/ is busy: another call holds $C/work.lock. Try again."
    sleep 0.1
  done
  trap 'rmdir "$C/work.lock" 2>/dev/null' EXIT
  trap 'exit 1' INT TERM HUP
}

# The item a number or file name names: F.
item() {
  [ -f "$W/$1.md" ] && case $1 in [0-9]*) F=$1.md; return ;; esac
  case $1 in
    *.md) [ -f "$W/$1" ] || die "work/$1 doesn't exist. The open ones: $cmd list"; F=$1; return ;;
    ''|*[!0-9]*) die "\"$1\" isn't a work item's number or file name. The open ones: $cmd list" ;;
  esac
  F=$(ls "$W" 2>/dev/null | awk -v n="$1" '/^[0-9]+.*\.md$/ { k = $0; sub(/[^0-9].*/, "", k); if (k + 0 == n + 0) print }')
  [ -n "$F" ] || die "there is no work item $1 in work/. The open ones: $cmd list"
  [ "$(printf '%s\n' "$F" | wc -l)" -gt 1 ] && die "more than one work item is $1 ($(printf '%s' "$F" | tr '\n' ' ')): give its file name instead"
  return 0
}

# Rewrites work/$F: env ST (status), WFOR (what it waits for), ASK (its Question), WK (sub-agents to
# add, comma-separated), RES (added to its Result). Exit 3: done without a Result; 4: not a work item.
EDIT='
function trim(s) { sub(/^([ \t]*\n)+/, "", s); sub(/[ \t\n]+$/, "", s); return s }
function bare(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); gsub(/^["\047]|["\047]$/, "", s); return s }
function workers(line,   v, a, m, i, out, seen, k) {
  v = line; sub(/^[^:]*:/, "", v); v = bare(v); sub(/^\[/, "", v); sub(/\]$/, "", v)
  m = split(v "," wk, a, ",")
  for (i = 1; i <= m; i++) { k = bare(a[i]); if (k != "" && !(k in seen)) { seen[k] = 1; out = out (out == "" ? "" : ", ") k } }
  return "workers: [" out "]"
}
{ sub(/\r$/, ""); L[++n] = $0 }
END {
  st = ENVIRON["ST"]; wf = ENVIRON["WFOR"]; ask = trim(ENVIRON["ASK"]); wk = ENVIRON["WK"]; res = trim(ENVIRON["RES"])
  gsub(/\r/, "", ask); gsub(/\r/, "", res); gsub(/[\r\n\t]+/, " ", wf)
  if (L[1] != "---") exit 4
  for (e = 2; e <= n && L[e] != "---"; e++) ;
  if (e > n) exit 4
  for (i = 2; i < e; i++) {
    line = L[i]; k = line; sub(/:.*/, "", k); k = bare(k)
    if (k == "status" && st != "") line = "status: " st
    else if (k == "waiting_for") { hasF = 1; if (st != "") line = (st == "waiting" ? "waiting_for: " wf : "waiting_for:") }
    else if (k == "workers") { hasW = 1; if (wk != "") line = workers(line) }
    else if (k == "accepted" && st != "") continue
    H[++h] = line
  }
  if (!hasW && wk != "") H[++h] = workers("")
  if (!hasF && st == "waiting") H[++h] = "waiting_for: " wf
  s = 0
  for (i = e + 1; i <= n; i++) {
    if (L[i] ~ /^## /) { s++; name[s] = bare(substr(L[i], 4)); continue }
    body[s] = body[s] L[i] "\n"
  }
  for (i = 1; i <= s; i++) { if (name[i] == "Question") q = i; if (name[i] == "Result") r = i }
  if (q && st != "" && st != "needs_you") drop[q] = 1
  if (q && st == "needs_you") body[q] = ask
  newq = !q && st == "needs_you"
  if (res != "") { if (r) body[r] = (trim(body[r]) == "" ? "" : trim(body[r]) "\n\n") res; else newr = 1 }
  if (st == "done" && !newr && (!r || trim(body[r]) == "")) exit 3
  print "---"; for (i = 1; i <= h; i++) print H[i]; print "---"
  if (trim(body[0]) != "") print trim(body[0])
  for (i = 1; i <= s; i++) {
    if (i == r && newq) { print "## Question"; print ask; newq = 0 }
    if (drop[i]) continue
    print "## " name[i]; if (trim(body[i]) != "") print trim(body[i])
  }
  if (newq) { print "## Question"; print ask }
  if (newr) { print "## Result"; print res }
}'
edit() {
  ST=$1 WFOR=$2 ASK=$3 WK=$4 RES=$5 awk "$EDIT" "$W/$F" > "$C/work.tmp"
  rc=$?
  [ "$rc" = 0 ] && mv "$C/work.tmp" "$W/$F" && return 0
  rm -f "$C/work.tmp"
  [ "$rc" = 3 ] && die "done needs a Result: what changed and how you checked it. $cmd set $id done --result - <<'EOF'"
  [ "$rc" = 4 ] && die "work/$F has no --- header: it isn't a work item"
  die "couldn't write work/$F"
}

# A text given as -: stdin, read only then (a Bash call with a heredoc in it leaves its other
# commands an open stdin, and a read there would never end). One - at most.
text() { if [ "$1" = - ]; then cat; else printf '%s' "$1"; fi; }
dashes() { n=0; for v in "$@"; do [ "$v" = - ] && n=$((n + 1)); done; [ "$n" -le 1 ] || die "only one text can be - (stdin)"; }
blank() { [ -z "$(flat "$1" | tr -d ' ')" ]; }

new() {
  title= project= wk= task=
  while [ $# -gt 0 ]; do
    case $1 in
      --project) [ $# -ge 2 ] || die "--project needs a folder"; project=$2; shift 2 ;;
      --worker) [ $# -ge 2 ] || die "--worker needs a sub-agent's name"; wk="$wk,$2"; shift 2 ;;
      --task) [ $# -ge 2 ] || die "--task needs a text, or - to read it from stdin"; task=$2; shift 2 ;;
      -?*) die "new doesn't take $1.
$usage" ;;
      *) [ -z "$title" ] || die "give the title as one quoted argument: $cmd new \"<title>\" --project <folder>"; title=$1; shift ;;
    esac
  done
  title=$(flat "$title")
  blank "$title" && die "it needs a title: $cmd new \"<title>\" --project <folder>"
  [ -n "$project" ] || die "say which project it is in: --project <its folder, from Projects in CLAUDE.md>"
  task=$(text "$task")
  slug=$(printf '%s' "$title" | tr 'A-Z' 'a-z' | tr -cs 'a-z0-9' '-' | sed 's/^-*//' | cut -c1-40 | sed 's/-*$//')
  [ -n "$slug" ] || slug=work
  mkdir -p "$W" || die "couldn't make $W"
  lock
  top=$( (ls "$W"; ls "$W/archive" 2>/dev/null) | awk '/^[0-9]/ { k = $0; sub(/[^0-9].*/, "", k); if (k + 0 > m) m = k + 0 } END { print m + 0 }')
  num=$((top + 1))
  F=$(printf '%03d' "$num")-$slug.md
  wl=$(printf '%s' "$wk" | tr ',' '\n' | awk 'NF && !seen[$0]++ { out = out (out == "" ? "" : ", ") $0 } END { print out }')
  {
    printf '%s\n' '---' "id: $num" "title: $title" "status: working" "project: $(flat "$project")" "workers: [$wl]" "waiting_for:" '---'
    blank "$task" || printf '## Task\n%s\n' "$task"
  } > "$C/work.tmp" && mv "$C/work.tmp" "$W/$F" || die "couldn't write work/$F"
  madeby "$F"
  logit "$F" "new $title --project $project --worker $wl"
  printf '%s\n' "$F"
}

set_() {
  [ $# -ge 1 ] || die "$usage"
  id=$1; item "$1"; shift
  st= wf= ask= wk= res=
  while [ $# -gt 0 ]; do
    case $1 in
      --for) [ $# -ge 2 ] || die "--for needs what it waits for"; wf=$2; shift 2 ;;
      --ask) [ $# -ge 2 ] || die "--ask needs what the person has to decide, or - to read it from stdin"; ask=$2; shift 2 ;;
      --result) [ $# -ge 2 ] || die "--result needs a text, or - to read it from stdin"; res=$2; shift 2 ;;
      --worker) [ $# -ge 2 ] || die "--worker needs a sub-agent's name"; wk="$wk,$2"; shift 2 ;;
      working|waiting|needs_you|done|canceled) [ -z "$st" ] || die "give one status"; st=$1; shift ;;
      *) die "\"$1\" isn't a status: use working, waiting, needs_you, done or canceled" ;;
    esac
  done
  dashes "$wf" "$ask" "$res"
  wf=$(text "$wf"); ask=$(text "$ask"); res=$(text "$res")
  [ -n "$st$wk$res" ] || die "say what changes: $cmd set $id working|waiting|needs_you|done|canceled, --result <text>, --worker <name>"
  if [ "$st" = needs_you ]; then
    blank "$ask" && die "needs_you needs what the person has to decide: $cmd set $id needs_you --ask \"<question>\" (or --ask - <<'EOF')"
  else
    [ -z "$ask" ] || die "--ask goes with needs_you only"
  fi
  if [ "$st" = waiting ]; then
    blank "$wf" && die "waiting needs what it waits for: $cmd set $id waiting --for \"<what>\""
  else
    [ -z "$wf" ] || die "--for goes with waiting only"
  fi
  lock
  edit "$st" "$wf" "$ask" "$wk" "$res"
  madeby "$F"
  logit "$F" "set $st$([ -n "$wf" ] && printf ' --for %s' "$wf")$([ -n "$ask" ] && printf ' --ask %s' "$ask")$([ -n "$wk" ] && printf ' --worker %s' "$wk")$([ -n "$res" ] && printf ' --result (%s bytes)' "$(printf '%s' "$res" | wc -c | tr -d ' ')")"
  printf '%s:%s%s\n' "$F" "$([ -n "$st" ] && printf ' %s' "$st")" "$([ -n "$res" ] && printf ' result added')"
}

list() {
  set -- "$W"/*.md
  [ -f "$1" ] || { echo "No open work items."; return 0; }
  # Done and not accepted yet: waits for the person to check it.
  # TRANSITION(0.2): only a file changed since To check began (.claude/accepted-before) can be one; an older done item counts as accepted. 0.2 起移除
  fresh=
  [ -f "$C/accepted-before" ] && fresh=$(find "$W" -maxdepth 1 -name '*.md' -newer "$C/accepted-before" 2>/dev/null | sed 's#.*/##' | tr '\n' '|')
  FRESH="|$fresh" awk '
function out() {
  if (t == "" || s == "canceled" || (s == "done" && (a != "" || !index(ENVIRON["FRESH"], "|" f "|")))) return
  printf "%s  %s  %s", f, (s == "done" ? "done, for the person to check" : s), t; if (w != "" && w != "[]") printf "  workers: %s", w; if (wf != "") printf "  waiting for: %s", wf; print ""; c++
}
FNR == 1 { out(); f = FILENAME; sub(/.*\//, "", f); t = s = w = wf = a = ""; h = ($0 ~ /^---\r?$/); next }
h == 1 { sub(/\r$/, ""); if ($0 == "---") { h = 2; next } k = $0; sub(/:.*/, "", k); v = $0; sub(/^[^:]*:[ \t]*/, "", v)
  if (k == "title") t = v; else if (k == "status") s = v; else if (k == "workers") w = v; else if (k == "waiting_for") wf = v; else if (k == "accepted") a = v }
END { out(); if (!c) print "No open work items." }' "$@"
}

# The PostToolUse hook: a work item written with Write or Edit is written down as made by this conversation too.
wrote() {
  j=$(cat)
  p=$(printf '%s' "$j" | sed -n 's/.*"file_path" *: *"\([^"]*\)".*/\1/p' | head -n 1 | sed 's#\\\\#/#g; s#\\#/#g')
  s=$(printf '%s' "$j" | sed -n 's/.*"session_id" *: *"\([^"]*\)".*/\1/p' | head -n 1)
  tool=$(printf '%s' "$j" | sed -n 's/.*"tool_name" *: *"\([^"]*\)".*/\1/p' | head -n 1)
  [ -n "$s" ] && sess=$s
  f=$(basename "$p")
  case $(dirname "$p") in */"$(basename "$d")"/work) ;; *) return 0 ;; esac
  case $f in *.md) ;; *) return 0 ;; esac
  [ -f "$W/$f" ] || return 0
  madeby "$f"
  logit "$f" "$tool"
}

case $1 in
  new) shift; new "$@" ;;
  set) shift; set_ "$@" ;;
  list) list ;;
  _wrote) wrote 2>/dev/null; exit 0 ;;
  *) die "$usage" ;;
esac
`;
