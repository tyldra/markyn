/** Pictures for formats such as Word, which cannot show every kind a page can. */

/** Drawn this much larger than shown, which stays sharp in print: 96 dots an inch become 384. */
const SCALE = 4;
/** Web views refuse a canvas far beyond this. */
const MOST_PIXELS = 48_000_000;
/** Drawn by the processor: in a virtual Mac, WebKit gives back nothing from the graphics card. */
const READ_BACK: CanvasRenderingContext2DSettings = { willReadFrequently: true };

export interface Raster {
  readonly url: string;
  /** How wide to show it, in CSS pixels. */
  readonly width: number;
}

/** An SVG as a large PNG. Null when it cannot be drawn. */
export async function drawSVG(svg: Element): Promise<Raster | null> {
  const box = (svg.getAttribute("viewBox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const read = (name: string) => {
    const value = svg.getAttribute(name) ?? "";
    return /^[\d.]+(?:px)?$/.test(value) ? Number.parseFloat(value) : null;
  };
  const [, , boxWidth = 300, boxHeight = 150] = box.length === 4 ? box : [];
  const width = read("width") ?? (read("height") ?? boxHeight) * (boxWidth / boxHeight);
  const height = read("height") ?? width * (boxHeight / boxWidth);
  if (!(width > 0 && height > 0)) return null;
  const scale = Math.min(SCALE, Math.sqrt(MOST_PIXELS / (width * height)));
  const copy = svg.cloneNode(true) as SVGElement;
  if (box.length !== 4) copy.setAttribute("viewBox", `0 0 ${width} ${height}`);
  // At its final size, so the shapes are drawn large instead of a small picture being stretched.
  copy.setAttribute("width", String(width * scale));
  copy.setAttribute("height", String(height * scale));
  copy.style.maxWidth = "none";
  const text = new XMLSerializer().serializeToString(copy);
  const url = await paint(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`);
  return url === null ? null : { url, width: Math.round(width) };
}

/** What Word and the like can show: PNG, JPEG and GIF stay exactly as they are. */
export async function portable(url: string): Promise<Raster | string | null> {
  if (/^data:image\/(?:png|jpeg|gif)[;,]/.test(url)) return url;
  if (!url.startsWith("data:image/svg")) return paint(url);
  const text = textOf(url);
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  return parsed.localName === "svg" ? drawSVG(parsed) : null;
}

const EMOJI =
  /\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\p{Emoji_Modifier}?(?:\u200D(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F?)\p{Emoji_Modifier}?)*/gu;
/** The size Apple draws its emoji at; a printed page shows them about 15 pixels large. */
const EMOJI_SIZE = 160;

/** Printing keeps emoji as the small pictures on the screen, so large ones take their place. */
export function enlargeEmoji(parent: HTMLElement): void {
  const drawn = new Map<string, HTMLImageElement | null>();
  const walker = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    if (text.parentElement?.closest("svg, math, style")) continue;
    const parts: (string | Node)[] = [];
    let end = 0;
    for (const { 0: emoji, index } of text.data.matchAll(EMOJI)) {
      if (!drawn.has(emoji)) drawn.set(emoji, drawEmoji(emoji));
      const image = drawn.get(emoji);
      if (!image) continue;
      parts.push(text.data.slice(end, index), image.cloneNode());
      end = index + emoji.length;
    }
    if (end > 0) text.replaceWith(...parts, text.data.slice(end));
  }
}

function drawEmoji(emoji: string): HTMLImageElement | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", READ_BACK);
  if (!context) return null;
  const font = `${EMOJI_SIZE}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"`;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(emoji).width);
  canvas.height = Math.ceil(EMOJI_SIZE * 1.2);
  // A new size resets the canvas.
  context.font = font;
  context.fillText(emoji, 0, EMOJI_SIZE * 0.95);
  const image = document.createElement("img");
  image.src = canvas.toDataURL("image/png");
  image.alt = emoji;
  image.style.cssText = `display: inline; width: ${canvas.width / EMOJI_SIZE}em; height: 1.2em; margin: 0; border-radius: 0; vertical-align: -0.25em`;
  return image;
}

/** The text in a `data:` address, which the page is not allowed to fetch. */
function textOf(url: string): string {
  const comma = url.indexOf(",");
  const data = url.slice(comma + 1);
  if (!url.slice(0, comma).endsWith(";base64")) return decodeURIComponent(data);
  return new TextDecoder().decode(Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)));
}

async function paint(url: string): Promise<string | null> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d", READ_BACK)?.drawImage(image, 0, 0);
    const drawn = canvas.toDataURL("image/png");
    // A canvas that could not be read gives "data:,", which would replace the picture with nothing.
    return drawn.startsWith("data:image/png") ? drawn : null;
  } catch {
    return null;
  }
}
