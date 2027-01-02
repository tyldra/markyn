import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { classHighlighter, highlightCode } from "@lezer/highlight";
import { type Config, sizes, themeURL } from "./config";
import { exportDiagram, tints } from "./diagram";
import { fontStack } from "./fonts";
import { formulas, type RenderContext, renderFragment } from "./html";
import { mathMarkup } from "./math";
import { isMdx } from "./mdx";
import { alerts, alertTitle } from "./preview/alerts";
import { contents, isContents } from "./preview/blocks";
import { drawProperties } from "./preview/properties";
import { propertiesEnd } from "./properties";
import { drawSVG, enlargeEmoji, portable, type Raster } from "./raster";
import documentCSS from "./styles/document.css?raw";
import exportCSS from "./styles/export.css?raw";
import { slug } from "./urls";

export interface Page {
  readonly text: string;
  /** Its ending says whether the text is MDX. */
  readonly name: string;
  readonly config: Config;
  readonly context: Omit<RenderContext, "mdx">;
}

/** The whole document as clean HTML, without anything of the editor. */
async function render(page: Page, scope: Element, themed = true): Promise<HTMLElement> {
  const main = arrange(page);
  drawAlerts(main);
  for (const { element, tex, display } of formulas(main)) {
    element.innerHTML = await mathMarkup(tex, display);
  }
  for (const code of main.querySelectorAll<HTMLElement>("code[data-language]"))
    await draw(code, scope, themed);
  return main;
}

/** The document's text with its contents, notes and boxes in place, and nothing drawn yet. */
function arrange(page: Page): HTMLElement {
  const context = { ...page.context, mdx: isMdx(page.name) };
  const main = document.createElement("main");
  main.className = "md-block";
  const body = page.text.replace(/^---\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, "");
  const { text, notes } = takeFootnotes(fenceProperties(body));
  main.append(renderFragment(text, context, { drawMath: false }));
  nameHeadings(main);
  drawContents(main);
  drawFootnotes(main, notes, context);
  drawTasks(main);
  return main;
}

/** Properties in the middle of a page travel through Markdown as code, which draw() turns back. */
function fenceProperties(source: string): string {
  const lines = source.split(/\r?\n/);
  const result: string[] = [];
  let fence: string | null = null;
  for (let index = 0; index < lines.length; index++) {
    const text = lines[index] ?? "";
    const mark = /^\s*(`{3,}|~{3,})/.exec(text)?.[1];
    if (mark && fence === null) fence = mark;
    else if (mark && fence !== null && mark.startsWith(fence)) fence = null;
    const end = fence === null ? propertiesEnd((number) => lines[number - 1], index + 1) : null;
    if (end === null) result.push(text);
    else {
      result.push("~~~~~~~~ markyn-properties", ...lines.slice(index, end), "~~~~~~~~", "");
      index = end - 1;
    }
  }
  return result.join("\n");
}

function nameHeadings(main: HTMLElement): void {
  const used = new Map<string, number>();
  for (const heading of main.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const name = slug(heading.textContent ?? "");
    const count = used.get(name) ?? 0;
    used.set(name, count + 1);
    heading.id = count === 0 ? name : `${name}-${count}`;
  }
}

function drawContents(main: HTMLElement): void {
  const headings = [...main.querySelectorAll(":scope > :is(h1, h2, h3, h4, h5, h6)")];
  for (const paragraph of main.querySelectorAll("p")) {
    if (!isContents(paragraph.textContent ?? "")) continue;
    const list = contents(
      headings.map((heading) => ({
        level: Number(heading.tagName.slice(1)),
        text: heading.textContent ?? "",
      })),
    );
    list.querySelectorAll("a").forEach((link, index) => {
      link.href = `#${headings[index]?.id ?? ""}`;
    });
    paragraph.replaceWith(list);
  }
}

/** Takes the notes out of the text; they go to the end of the page. */
function takeFootnotes(source: string): { text: string; notes: Map<string, string> } {
  const notes = new Map<string, string>();
  const kept: string[] = [];
  let fence: string | null = null;
  let open: string | null = null;
  for (const line of source.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && fence === null) fence = mark;
    else if (mark && fence !== null && mark.startsWith(fence)) fence = null;
    const label = fence === null ? /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line) : null;
    if (label?.[1]) {
      open = label[1];
      notes.set(open, label[2] ?? "");
    } else if (open !== null && /^(?: {2,}|\t)\S/.test(line)) {
      notes.set(open, `${notes.get(open)}\n${line.trim()}`);
    } else {
      open = null;
      kept.push(line);
    }
  }
  return { text: kept.join("\n"), notes };
}

function drawFootnotes(
  main: HTMLElement,
  notes: ReadonlyMap<string, string>,
  context: RenderContext,
): void {
  const order: string[] = [];
  for (const mention of main.querySelectorAll<HTMLElement>("sup[data-footnote]")) {
    const id = mention.dataset.footnote ?? "";
    if (!notes.has(id)) {
      mention.replaceWith(`[^${id}]`);
      continue;
    }
    if (!order.includes(id)) {
      order.push(id);
      mention.id = `note-${order.length}-from`;
    }
    const link = document.createElement("a");
    link.textContent = String(order.indexOf(id) + 1);
    link.href = `#note-${order.indexOf(id) + 1}`;
    mention.replaceChildren(link);
  }
  if (order.length === 0) return;
  const list = document.createElement("ol");
  list.className = "md-footnotes";
  order.forEach((id, index) => {
    const item = document.createElement("li");
    item.id = `note-${index + 1}`;
    item.append(renderFragment(notes.get(id) ?? "", context, { drawMath: false }));
    const back = document.createElement("a");
    back.href = `#note-${index + 1}-from`;
    back.textContent = "↩";
    back.setAttribute("aria-label", "Back to the text");
    (item.querySelector(":scope > p:last-of-type") ?? item).append(" ", back);
    list.append(item);
  });
  main.append(list);
}

const alertMark = new RegExp(`^\\[!(${Object.keys(alerts).join("|")})\\]\\s*`, "i");

function drawAlerts(main: HTMLElement): void {
  for (const quote of main.querySelectorAll("blockquote")) {
    const text = quote.querySelector(":scope > p")?.firstChild;
    const kind = alertMark.exec(text?.textContent ?? "");
    if (!text || !kind?.[1]) continue;
    text.textContent = (text.textContent ?? "").slice(kind[0].length);
    const name = kind[1].toLowerCase();
    const title = document.createElement("p");
    title.append(alertTitle(kind[1].toUpperCase()));
    quote.classList.add("md-alert", `md-alert-${name}`);
    quote.prepend(title);
  }
}

function drawTasks(main: HTMLElement): void {
  for (const item of main.querySelectorAll("li")) {
    // Items with space between them hold paragraphs, after a line break.
    const first = item.firstChild;
    const isBare = first instanceof Text && first.data.trim() !== "";
    const text = isBare ? first : item.querySelector(":scope > p")?.firstChild;
    const mark = /^\s*\[([ xX])\]\s+/.exec(text?.textContent ?? "");
    if (!text || !mark) continue;
    text.textContent = (text.textContent ?? "").slice(mark[0].length);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = true;
    box.toggleAttribute("checked", mark[1] !== " ");
    item.classList.add("md-task");
    text.parentNode?.insertBefore(box, text);
  }
}

async function draw(code: HTMLElement, scope: Element, themed: boolean): Promise<void> {
  const name = code.dataset.language ?? "";
  const text = code.textContent ?? "";
  if (name === "markyn-properties") {
    const properties = drawProperties(text.trimEnd());
    if (properties) code.parentElement?.replaceWith(properties);
    return;
  }
  if (name === "mermaid") {
    const figure = document.createElement("figure");
    figure.className = "md-block-diagram";
    try {
      const drawing = await exportDiagram(text, scope);
      figure.innerHTML = themed ? withThemeColors(drawing, scope) : drawing;
      code.parentElement?.replaceWith(figure);
    } catch {
      // A diagram with a mistake is exported as the text it is.
    }
    return;
  }
  const support = await LanguageDescription.matchLanguageName(languages, name, false)?.load();
  if (!support) return;
  code.replaceChildren();
  highlightCode(
    text,
    support.language.parser.parse(text),
    classHighlighter,
    (part, classes) => {
      const span = classes ? document.createElement("span") : null;
      if (span) {
        span.className = classes;
        span.textContent = part;
      }
      code.append(span ?? part);
    },
    () => code.append("\n"),
  );
}

/** Mermaid writes fixed colors; naming the theme's instead lets a page follow light and dark. */
function withThemeColors(svg: string, scope: Element): string {
  const style = getComputedStyle(scope);
  const names = ["text", "accent", "muted", "line", "code-paper", "paper"];
  const mixed = tints(scope).filter(({ color }) => color.startsWith("#"));
  return svg.replace(/<style[^>]*>[\s\S]*?<\/style>| (?:style|fill|stroke)="[^"]*"/g, (css) =>
    names.reduce(
      (result, name) => {
        const color = style.getPropertyValue(`--md-${name}`).trim();
        return color.startsWith("#")
          ? result.replace(new RegExp(`${color}(?![0-9a-f])`, "gi"), `var(--md-${name})`)
          : result;
      },
      mixed.reduce((result, { color, css: mix }) => result.replaceAll(color, mix), css),
    ),
  );
}

async function read(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} could not be read`);
  return response.text();
}

async function dataURL(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} could not be read`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Puts local pictures in the page itself, so it can be moved or sent on its own. */
async function embedMedia(main: HTMLElement, mediaBase: string): Promise<void> {
  const local = `${mediaBase}/file/`;
  for (const element of main.querySelectorAll("[src], [srcset], [poster]")) {
    for (const name of ["src", "srcset", "poster"]) {
      const value = element.getAttribute(name);
      if (!value?.includes(local)) continue;
      const parts = name === "srcset" ? value.split(", ") : [value];
      const embedded = await Promise.all(
        parts.map(async (part) => {
          const [url = "", size] = part.split(" ");
          if (!url.startsWith(local)) return part;
          const data = await dataURL(url).catch(() => null);
          return data && (size ? `${data} ${size}` : data);
        }),
      );
      const found = embedded.filter((part) => part !== null);
      if (found.length > 0) element.setAttribute(name, found.join(", "));
      // A picture that is missing shows its description.
      else element.removeAttribute(name);
    }
  }
}

/** Fonts and sizes: the user's choices, else the theme's, else what every computer has. */
function typography({ settings }: Config, scope: string): string {
  const chosen = {
    "--user-font": settings.fontFamily && fontStack(settings.fontFamily),
    "--user-heading-font": settings.headingFontFamily && fontStack(settings.headingFontFamily),
    "--user-code-font": settings.codeFontFamily && fontStack(settings.codeFontFamily),
    ...sizes(settings),
  };
  const lines = Object.entries(chosen).flatMap(([property, value]) =>
    value ? [`  ${property}: ${value};\n`] : [],
  );
  return `:where(${scope}) {
  --md-font: var(--user-font, system-ui), -apple-system, "Segoe UI", Roboto, sans-serif;
  --md-heading-font: var(--user-heading-font, var(--md-font)), var(--md-font);
  --md-code-font: var(--user-code-font, ui-monospace), "SF Mono", Menlo, Consolas, monospace;
}
${scope} {
${lines.join("")}}`;
}

const escapeHTML = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * One HTML file that looks like the document here, light or dark as its reader prefers. Without
 * styles, it is only the content.
 */
export async function exportPage(page: Page, styled = true): Promise<string> {
  const { context } = page;
  const [main, css] = await Promise.all([
    styled
      ? render(page, document.documentElement)
      : inLightTheme(page, (scope) => render(page, scope, false)),
    styled ? pageStyles(page) : null,
  ]);
  await embedMedia(main, context.mediaBase);
  const title = main.querySelector("h1")?.textContent ?? page.name.replace(/\.\w+$/, "");
  const style =
    css === null ? "" : `<style>\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>\n`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHTML(title.trim())}</title>
${style}</head>
<body>
${main.outerHTML}
</body>
</html>
`;
}

async function pageStyles({ config, context }: Page): Promise<string> {
  const { lightTheme, darkTheme } = config.settings;
  const [light, dark, user] = await Promise.all([
    read(themeURL(lightTheme, config, context.mediaBase)),
    read(themeURL(darkTheme, config, context.mediaBase)),
    config.hasUserCSS ? read(`${context.mediaBase}/config/user.css`) : "",
  ]);
  return [
    light,
    `@media (prefers-color-scheme: dark) {\n${dark}\n}`,
    typography(config, ":root"),
    documentCSS,
    exportCSS,
    user,
  ].join("\n");
}

/** Does something with an element that has the light theme, whatever the window shows. */
async function inLightTheme<T>(page: Page, work: (scope: Element) => Promise<T>): Promise<T> {
  const scope = await lightContainer(page);
  document.body.append(scope);
  try {
    return await work(scope);
  } finally {
    scope.remove();
  }
}

/**
 * The document as HTML that Pandoc reads for Word and the like. Formulas stay formulas, notes stay
 * notes, and pictures are of a kind those formats show, large enough to print.
 */
export async function convertiblePage(page: Page): Promise<string> {
  const main = arrange(page);
  for (const { element, tex, display } of formulas(main)) {
    const span = document.createElement("span");
    span.className = `math ${display ? "display" : "inline"}`;
    span.textContent = display ? `\\[${tex}\\]` : `\\(${tex}\\)`;
    element.replaceWith(span);
  }
  markNotes(main);
  drawAlerts(main);
  for (const icon of main.querySelectorAll(".md-alert > p:first-child svg")) icon.remove();
  for (const title of main.querySelectorAll(".md-alert > p:first-child")) {
    const strong = document.createElement("strong");
    strong.append(...title.childNodes);
    title.append(strong);
  }
  for (const picture of main.querySelectorAll("picture")) {
    const image = picture.querySelector("img");
    const light = picture.querySelector('source[media*="light"]')?.getAttribute("srcset");
    const url = light?.split(", ")[0]?.split(" ")[0];
    if (image && url) image.src = url;
    if (image) picture.replaceWith(image);
  }
  await embedMedia(main, page.context.mediaBase);
  for (const image of main.querySelectorAll("img")) {
    image.removeAttribute("srcset");
    const url = image.getAttribute("src") ?? "";
    if (!url.startsWith("data:")) continue;
    const drawn = await portable(url).catch(() => null);
    if (drawn === null) image.removeAttribute("src");
    else if (typeof drawn === "string") image.src = drawn;
    else show(image, drawn);
  }
  await inLightTheme(page, async (scope) => {
    for (const code of main.querySelectorAll<HTMLElement>("code[data-language]")) {
      const name = code.dataset.language ?? "";
      const block = code.parentElement;
      if (!block) continue;
      block.className = name;
      if (name === "mermaid") {
        const picture = await diagramPicture(code.textContent ?? "", scope).catch(() => null);
        if (picture) block.replaceWith(picture);
      }
    }
  });
  return main.innerHTML;
}

async function diagramPicture(code: string, scope: Element): Promise<HTMLElement | null> {
  const holder = document.createElement("template");
  holder.innerHTML = await exportDiagram(code, scope, true);
  const svg = holder.content.querySelector("svg");
  const drawn = svg && (await drawSVG(svg));
  if (!drawn) return null;
  const image = document.createElement("img");
  image.alt = "Diagram";
  show(image, drawn);
  const paragraph = document.createElement("p");
  paragraph.append(image);
  return paragraph;
}

function show(image: HTMLImageElement, { url, width }: Raster): void {
  image.src = url;
  if (!image.hasAttribute("width") && !image.hasAttribute("height")) image.width = width;
}

/** Names the parts of footnotes as Pandoc knows them. */
function markNotes(main: HTMLElement): void {
  for (const link of main.querySelectorAll("sup[data-footnote] > a")) {
    link.setAttribute("role", "doc-noteref");
  }
  const list = main.querySelector("ol.md-footnotes");
  if (!list) return;
  for (const note of list.children) {
    note.setAttribute("role", "doc-endnote");
    note.querySelector(':scope a[href$="-from"]:last-of-type')?.remove();
  }
  const section = document.createElement("section");
  section.setAttribute("role", "doc-endnotes");
  list.replaceWith(section);
  section.append(list);
}

/** An element for the page's body, unseen on the screen, with the light theme of its own. */
async function lightContainer(page: Page): Promise<HTMLElement> {
  const { config, context } = page;
  const light = await read(themeURL(config.settings.lightTheme, config, context.mediaBase));
  const style = document.createElement("style");
  // The theme's colors for this element only, so the window keeps its own.
  style.textContent = [
    light.replaceAll(":root", ".print-page"),
    typography(config, ".print-page"),
    `@media print {\n${exportCSS}\n}`,
  ].join("\n");
  const container = document.createElement("div");
  container.className = "print-page";
  container.append(style);
  return container;
}

/** Puts the document, in the light theme, where only the printer sees it. */
export async function printPage(page: Page): Promise<void> {
  const container = await lightContainer(page);
  document.querySelector(".print-page")?.remove();
  document.body.append(container);
  // After the colors are in place, as diagrams are drawn in them.
  const main = await render(page, container);
  for (const source of main.querySelectorAll('source[media*="dark"]')) source.remove();
  enlargeEmoji(main);
  container.append(main);
  await Promise.all(
    [...main.querySelectorAll("img")].map((image) => image.decode().catch(() => undefined)),
  );
}
