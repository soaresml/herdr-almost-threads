// Chat mode: the composer's pictures as marks in a message's text. No imports, so
// `node tests/chat.test.mjs` can load it.

// Pictures in the composer are tokens in its text, where they were pasted (the token's text is the
// picture's path, its label "Image k"). Everywhere else a message is { text, images }, its text
// marking each picture's place with "[Image k]" (no #: Claude Code's own "[Image #n]" counts
// over the whole session). Claude Code takes a picture only from a path on a line of its own and
// puts them all first, so they are sent first and the marks stay where they were.
// A file that isn't a picture is a token too (id "file-…"), its text the "@path" sent for it.
const MARK = /\[Image (\d+)\]/g;
export const isFileToken = (token) => String(token?.id ?? "").startsWith("file-");

/** A composer's content ({ text, tokens }) as a message: a picture's token becomes "[Image k]", a
 *  file's its "@path". */
export function contentToMessage(content) {
  const text = String(content?.text ?? "");
  const spans = [...(content?.tokens ?? [])].sort((a, b) => a.range.start - b.range.start);
  let out = "", at = 0;
  const images = [];
  for (const s of spans) {
    out += text.slice(at, s.range.start);
    at = s.range.end;
    if (isFileToken(s.token)) { out += s.token.text; continue; }
    images.push(s.token.text);
    out += `[Image ${images.length}]`;
  }
  return { text: out + text.slice(at), images };
}

/** A message as composer content: its marks become tokens; pictures it doesn't mark go first. */
export function messageToContent(text, images = [], idOf = (i) => `img-${i}`) {
  const list = images ?? [];
  const used = new Set();
  const src = String(text ?? "");
  let out = "", at = 0;
  const tokens = [];
  const put = (i) => {
    const path = String(list[i]);
    tokens.push({ range: { start: out.length, end: out.length + path.length }, token: { id: idOf(tokens.length), text: path, label: "" } });
    out += path;
  };
  const lead = list.map((_, i) => i).filter((i) => !src.match(new RegExp(`\\[Image ${i + 1}\\]`)));
  for (const i of lead) { put(i); used.add(i); out += " "; }
  for (const m of src.matchAll(MARK)) {
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= list.length || used.has(i)) continue;
    out += src.slice(at, m.index);
    put(i); used.add(i);
    at = m.index + m[0].length;
  }
  out += src.slice(at);
  tokens.forEach((s, k) => { s.token.label = `Image ${k + 1}`; });
  return { text: out, tokens };
}

/** "[Image k]" marks in a message's text, for showing each picture in its place. */
export function imageParts(text, count) {
  const parts = [];
  let at = 0;
  for (const m of String(text ?? "").matchAll(MARK)) {
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= count) continue;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ image: i });
    at = m.index + m[0].length;
  }
  if (at < String(text ?? "").length) parts.push({ text: text.slice(at) });
  return parts;
}
