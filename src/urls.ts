/** How the page reaches files and which addresses it may load. */
const scheme = /^[a-z][a-z0-9+.-]*:/i;
const drive = /^[a-z]:[\\/]/i;

/** An image address from the document, as one the page can load; null when it cannot be. */
export function resolveMedia(
  src: string,
  dir: string | null,
  remote: boolean,
  mediaBase: string,
): string | null {
  const trimmed = src.trim();
  if (trimmed === "") return null;
  if (/^data:image\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return remote ? `https:${trimmed}` : null;
  // Pages written long ago name http, which the page may not load; their sites answer to https too.
  if (/^https?:/i.test(trimmed)) return remote ? trimmed.replace(/^http:/i, "https:") : null;
  let path = trimmed;
  if (/^file:\/\//i.test(path)) path = path.replace(/^file:\/\/(localhost)?/i, "");
  else if (scheme.test(path) && !drive.test(path)) return null;
  path = path.replace(/[?#].*$/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // A stray percent sign: the name is meant literally.
  }
  path = path.replace(/\\/g, "/");
  // The app knows where "~" is; the page does not.
  if (!path.startsWith("/") && !path.startsWith("~/") && !drive.test(path)) {
    if (dir === null) return null;
    path = `${dir}/${path}`;
  }
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(encodeURIComponent(part));
  }
  return `${mediaBase}/file/${parts.join("/")}`;
}

/** Resolves every candidate of a srcset, which Typora leaves relative to its own page. */
export function resolveSrcset(
  srcset: string,
  dir: string | null,
  remote: boolean,
  mediaBase: string,
): string {
  const candidates: string[] = [];
  for (const match of srcset.matchAll(/\s*([^\s,]\S*[^\s,]|[^\s,])(\s+[\d.]+[wxh])?\s*(?:,|$)/g)) {
    const url = resolveMedia(match[1] ?? "", dir, remote, mediaBase);
    if (url) candidates.push(`${url}${match[2]?.replace(/\s+/, " ") ?? ""}`);
  }
  return candidates.join(", ");
}

/** GitHub's heading anchors. */
export function slug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");
}

/** The path that leads from one file to another, both named from the same folder. */
export function relativePath(from: string, to: string): string {
  const start = from.split("/").slice(0, -1);
  const end = to.split("/");
  let shared = 0;
  while (shared < start.length && shared < end.length - 1 && start[shared] === end[shared])
    shared++;
  return [...start.slice(shared).map(() => ".."), ...end.slice(shared)].join("/");
}
