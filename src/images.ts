/** Pictures pasted or dropped into the text. */
const LARGEST = 50 * 1024 * 1024;

/**
 * The pictures in a paste or drop. Text wins when there is both, as word processors add a
 * picture of the text they copy; a copied file brings its own name as text.
 */
export function picturesIn(data: DataTransfer | null): File[] {
  const pictures = [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));
  const text = data?.getData("text/plain").trim() ?? "";
  const names = new Set(pictures.map((file) => file.name));
  const onlyNames = text.split(/\r?\n/).every((line) => names.has(line.split("/").at(-1) ?? ""));
  return text === "" || onlyNames ? pictures : [];
}

/** The address of a picture dragged out of a web page, which comes as HTML. */
export function webPictureIn(data: DataTransfer | null): string | null {
  const html = data?.getData("text/html") ?? "";
  if (!/<img\s/i.test(html)) return null;
  const page = new DOMParser().parseFromString(html, "text/html");
  const images = page.querySelectorAll("img");
  const src = images[0]?.getAttribute("src") ?? "";
  // Part of a page with words in it is text, not a picture.
  const alone = images.length === 1 && page.body.textContent.trim() === "";
  return alone && /^https?:\/\//i.test(src) ? src : null;
}

export function tooLarge(file: File): boolean {
  return file.size > LARGEST;
}

/** Copied screenshots are all called image.png; the time tells them apart. */
export function pictureName(file: File, now: Date): string {
  const [kind = "png"] = file.type.replace("image/", "").replace("jpeg", "jpg").split("+");
  if (file.name && !/^image\.\w+$/i.test(file.name)) {
    return file.name.includes(".") ? file.name : `${file.name}.${kind}`;
  }
  const two = (value: number) => String(value).padStart(2, "0");
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join("-");
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join("");
  return `pasted-${day}-${time}.${kind}`;
}

export function imageMarkdown(path: string): string {
  const name =
    path
      .replace(/^(https?:[^?#]*).*$/i, "$1")
      .split("/")
      .at(-1)
      ?.replace(/\.\w+$/, "") ?? "";
  const alt = name.startsWith("pasted-") ? "" : name.replace(/[[\]\\]/g, "\\$&");
  // A web address is already escaped, and its ? and # mean something.
  const special = /^https?:/i.test(path) ? /[\s()<>]/g : /[\s()<>#?%]/g;
  const address = path.replace(
    special,
    (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
  );
  return `![${alt}](${address})`;
}
