import { forceParsing } from "@codemirror/language";
import { host } from "./bridge";
import type { Editor } from "./editor";
import { convertiblePage, exportPage } from "./export";
import { monospaced } from "./fonts";
import { renderFragment } from "./html";
import { isMdx } from "./mdx";
import { previewOptions } from "./preview/state";
import type { Session } from "./session.svelte";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const sample = `# Title

> [!NOTE]
> A note[^1] with $x^2$

- [x] Done

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

---
status: draft
tags: [a, b]
---

<script>x()</script>

[^1]: The footnote
`;

/** Whether a link in a table and one in HTML lead somewhere; both go to a heading, not out. */
async function followsBlockLinks({ view }: Editor, mdx: boolean): Promise<boolean> {
  const end = view.state.doc.length;
  const added =
    '\n\n# Smoke target\n\n| Link |\n| --- |\n| [go](#smoke-target) |\n\n<p><a href="#smoke-target">go</a></p>\n\nEnd\n';
  view.dispatch({ changes: { from: end, insert: added }, selection: { anchor: end } });
  const heading = view.state.doc.toString().lastIndexOf("# Smoke target");
  let followed = 0;
  // MDX has no HTML blocks: a tag there is a component.
  const kinds = mdx ? ["table"] : ["table", "html"];
  for (const kind of kinds) {
    const last = view.state.doc.length;
    view.dispatch({ selection: { anchor: last }, scrollIntoView: true });
    await pause(200);
    const link = view.contentDOM.querySelector(`.md-block-${kind} a[href="#smoke-target"]`);
    for (const type of ["mousedown", "mouseup", "click"]) {
      link?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, metaKey: true }));
    }
    const { head } = view.state.selection.main;
    if (link && head >= heading && head < heading + 20) followed++;
  }
  view.dispatch({ changes: { from: end, to: view.state.doc.length } });
  return followed === kinds.length;
}

/**
 * The editor parses a little at a time and draws a line's Markdown as plain text until it gets
 * there, which on a busy machine is later than any fixed wait.
 */
async function drawn(view: Editor["view"]): Promise<void> {
  forceParsing(view, view.state.doc.length, 5000);
  await pause(60);
}

/**
 * Where an empty line shows the cursor is where its first letter goes, whatever starts the line.
 * Returns the line starts where it is not, with both positions.
 */
async function cursorJumps({ view }: Editor): Promise<string[]> {
  const end = view.state.doc.length;
  const jumps: string[] = [];
  for (const start of [
    "- [ ] ",
    "- ",
    "1. ",
    "10. ",
    "- a\n  - ",
    "- a\n  - [ ] ",
    "> ",
    "> - ",
    "## ",
  ]) {
    const added = `\n\n${start}`;
    const at = end + added.length;
    view.dispatch({
      changes: { from: end, to: view.state.doc.length, insert: added },
      selection: { anchor: at },
      scrollIntoView: true,
    });
    await drawn(view);
    const empty = view.coordsAtPos(at)?.left ?? Number.NaN;
    view.dispatch({ changes: { from: at, insert: "a" }, selection: { anchor: at + 1 } });
    await drawn(view);
    const letter = view.coordsAtPos(at, 1)?.left ?? Number.NaN;
    // Not "> 1", which a position that was never found would pass.
    if (!(Math.abs(letter - empty) <= 1)) {
      jumps.push(`${JSON.stringify(start)}: ${empty} empty, ${letter} with a letter`);
    }
  }
  view.dispatch({ changes: { from: end, to: view.state.doc.length } });
  return jumps;
}

/** Every page of the settings opens, and a shortcut comes back from keymap.json. */
async function settingsWork(session: Session): Promise<boolean> {
  session.run("app.settings");
  await pause(100);
  const titles = new Set<string>();
  for (const item of document.querySelectorAll<HTMLButtonElement>(".settings nav button")) {
    item.click();
    await pause(60);
    titles.add(document.querySelector(".settings h1")?.textContent ?? "");
  }
  const { revision } = session.config;
  session.updateKeymap({ "view.toggleFocus": "F6" });
  for (let tries = 0; session.config.revision === revision && tries < 50; tries++) await pause(100);
  const kept =
    session.config.revision !== revision && session.keyFor("view.toggleFocus", "") === "F6";
  session.closePanel();
  await pause(100);
  return titles.size === 6 && kept && document.querySelector(".settings") === null;
}

/**
 * A list of fonts opens with every name in it, and moves neither itself nor the window after.
 * Returns what did not hold.
 */
async function fontListFaults(session: Session): Promise<string[]> {
  session.run("app.settings");
  await pause(100);
  const content = document.querySelector(".settings .content");
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(".settings .font > button")];
  const faults = buttons.length === 3 ? [] : [`${buttons.length} lists`];
  for (const button of buttons) {
    button.click();
    const list = () => button.parentElement?.querySelector(".list");
    while (!list()) await nextTask();
    const look = () =>
      `${list()?.childElementCount} rows, button at ${button.getBoundingClientRect().top}, scrolled ${content?.scrollTop}`;
    const opened = look();
    if ((list()?.childElementCount ?? 0) <= 2) faults.push(`opened with ${opened}`);
    await pause(300);
    if (look() !== opened) faults.push(`${opened}; then ${look()}`);
  }
  const scrollers = [document.documentElement, document.body, document.querySelector("#app")];
  const scrolled = scrollers.map((part) => part?.scrollTop);
  if (scrolled.some((top) => top !== 0)) faults.push(`window scrolled ${scrolled.join(", ")}`);
  session.closePanel();
  await pause(100);
  return faults;
}

/** Whether the user's icon is drawn: its style is on, and the picture may be used as a mask. */
async function ownIconShows(): Promise<boolean> {
  const icon = document.querySelector('svg[data-icon="find"]');
  const url = /url\("(.+?)"\)/.exec(icon ? getComputedStyle(icon).maskImage : "")?.[1];
  if (!url?.includes("/config/icons/find.svg")) return false;
  const picture = new Image();
  picture.crossOrigin = "anonymous";
  picture.src = url;
  return picture.decode().then(
    () => true,
    () => false,
  );
}

/** Only for a throwaway file, as it writes: a change reaches the disk without being asked to. */
async function savesByItself(session: Session, editor: Editor): Promise<boolean> {
  const { view } = editor;
  const onDisk = async () => (await host.reload()).text;
  const settle = async () => {
    for (let tries = 0; session.dirty && tries < 40; tries++) await pause(100);
  };
  const before = editor.text;
  view.dispatch({ changes: { from: 0, insert: "Off. " } });
  await pause(1500);
  const waits = session.dirty && (await onDisk()) === before;
  session.updateSettings({ autosave: true });
  await settle();
  const saved = !session.dirty && (await onDisk()) === editor.text;
  view.dispatch({ changes: { from: 0, to: 5 } });
  await settle();
  const again = (await onDisk()) === before;
  session.updateSettings({ autosave: false });
  return waits && saved && again;
}

/** The text and its page grow with the window; here the growth is set by hand. */
function growsWithWindow(view: Editor["view"]): boolean {
  const root = document.documentElement;
  const size = () => Number.parseFloat(getComputedStyle(view.contentDOM).fontSize);
  root.style.setProperty("--md-grow", "0px");
  const small = size();
  root.style.setProperty("--md-grow", "2000px");
  const large = size();
  root.style.removeProperty("--md-grow");
  return small === 17 && large === 24;
}

/** Timers in a hidden window run once a second, too seldom to see a state between two others. */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/**
 * A theme for the other appearance changes nothing until that is in use. Then the page and the
 * window around it take it in one step, and go back in one.
 */
async function themeFaults(session: Session): Promise<readonly string[]> {
  const look = () => {
    const root = getComputedStyle(document.documentElement);
    const bar = document.querySelector("#title-bar") ?? document.body;
    return [
      session.dark,
      root.colorScheme,
      getComputedStyle(document.body).backgroundColor,
      getComputedStyle(bar).backgroundColor,
    ].join(" ");
  };
  const seen = [look()];
  // A busy computer can take seconds to switch. From then on, a second change is a flash.
  const watch = async (looks: number) => {
    const latest = performance.now() + 10_000;
    let until = performance.now() + 1000;
    while (performance.now() < until) {
      await nextTask();
      const now = look();
      if (now !== seen.at(-1)) seen.push(now);
      if (seen.length < looks) until = Math.min(performance.now() + 1000, latest);
    }
  };
  const { dark } = session;
  const { appearance, lightTheme, darkTheme } = session.config.settings;
  session.run("app.settings");
  await pause(100);
  // The themes for the appearance in use come first.
  const other = document.querySelectorAll(".settings .themes")[1];
  other?.querySelector<HTMLInputElement>("label:nth-child(4) input")?.click();
  await watch(1);
  const chosen = dark ? session.config.settings.lightTheme : session.config.settings.darkTheme;
  const waited = seen.length === 1 && chosen === (dark ? "github-light" : "github-dark");
  session.closePanel();
  session.updateSettings({ appearance: dark ? "light" : "dark" });
  await watch(2);
  session.updateSettings({ appearance });
  await watch(3);
  session.updateSettings({ lightTheme, darkTheme });
  const passed = waited && seen.length === 3 && seen[0] === seen[2] && session.dark === dark;
  return passed ? [] : [`chose ${chosen}`, ...seen];
}

/** Whether the diagram became a picture with several dots for each one shown. */
async function isSharp(html: string): Promise<boolean> {
  const holder = document.createElement("template");
  holder.innerHTML = html;
  const shown = holder.content.querySelector<HTMLImageElement>('img[alt="Diagram"]');
  if (!shown?.src.startsWith("data:image/png")) return false;
  const image = new Image();
  image.src = shown.src;
  await image.decode();
  return image.naturalWidth >= 3 * Number(shown.getAttribute("width"));
}

/** What the real web view shows, for `scripts/smoke.sh`. Loaded only when the app asks for it. */
export async function check(session: Session, editor: Editor): Promise<unknown> {
  const { view } = editor;
  const sidebarStartsClosed = session.sidebar === null;
  const hasNumbers = () => view.dom.querySelector(".md-numbers") !== null;
  const startsWithoutNumbers = !hasNumbers();
  session.updateSettings({ lineNumbers: true });
  const numbersLines = startsWithoutNumbers && hasNumbers();
  const before = editor.text;
  const seen = new Map<string, boolean>();
  const step = view.scrollDOM.clientHeight || 600;
  for (let top = 0; top <= view.scrollDOM.scrollHeight; top += step) {
    view.scrollDOM.scrollTop = top;
    await pause(100);
    for (const image of view.contentDOM.querySelectorAll<HTMLImageElement>("img[src]")) {
      const url = image.currentSrc || image.src;
      if (url.startsWith("http") && !url.includes("markyn.localhost")) continue;
      for (let tries = 0; !image.complete && tries < 10; tries++) await pause(100);
      seen.set(url, image.naturalWidth > 0);
    }
  }
  for (const view of ["outline", "files", null] as const) {
    session.showSidebar(view);
    await pause(100);
  }
  const editorOutlivesSidebar = view.dom.isConnected;
  session.run("view.toggleSource");
  const sourceShowsMarkdown = view.contentDOM.querySelector(".md-block") === null;
  session.run("view.toggleSource");
  const blockLinksFollow = await followsBlockLinks(editor, isMdx(session.document.name));
  const jumps = await cursorJumps(editor);
  const themeSwitches = await themeFaults(session);
  const textGrowsWithWindow = growsWithWindow(view);
  const revision = session.config.revision;
  session.updateSettings({ fontSize: 19 });
  for (let tries = 0; session.config.revision === revision && tries < 50; tries++) await pause(100);

  const hostile = [false, true].map((mdx) => {
    const element = document.createElement("div");
    element.append(
      renderFragment(
        '<img src="a.png" onerror="x()"><script>x()</script><iframe src="https://example.com"></iframe>' +
          '<a href="javascript:x()">link</a><svg><script>x()</script></svg>\n\n' +
          'text <script>x()</script> <a href="javascript:x()" onclick="x()">link</a>\n\n<script>x()</script>',
        { dir: "/", remoteImages: false, mediaBase: "", mdx },
      ),
    );
    return element;
  });
  const canRun = (element: Element) =>
    element.querySelector("script, iframe") !== null ||
    [...element.querySelectorAll("*")].some((child) =>
      [...child.attributes].some(({ name, value }) => /^on/i.test(name) || /script:/i.test(value)),
    );
  const source = {
    text: sample,
    name: "sample.md",
    config: session.config,
    context: view.state.facet(previewOptions),
  };
  const page = await exportPage(source).catch((error: unknown) => String(error));
  const plain = await exportPage(source, false).catch((error: unknown) => String(error));
  const converted = await convertiblePage(source).catch((error: unknown) => String(error));
  const parts = [
    "<math",
    "<svg",
    "md-alert-note",
    "md-chip",
    'id="note-1"',
    'type="checkbox"',
    "--md-paper",
  ];
  const listing = await host.listFolder("").catch(() => null);
  const fonts = await host.listFonts().catch(() => []);
  const codeFonts = monospaced(fonts);

  const fontLists = await fontListFaults(session);
  const settingsOpen = await settingsWork(session);
  const throwaway = session.document.name === "Throwaway.md";
  const autosaves = !throwaway || (await savesByItself(session, editor));

  const ownIcon = await ownIconShows();
  const part = document.querySelector("#title-bar button");

  const passed = {
    ownIcon,
    partsCanBeStyled:
      part !== null && getComputedStyle(part).getPropertyValue("--smoke-part").trim() === "on",
    settingsOpen,
    fontListsOpen: fontLists.length === 0,
    autosaves,
    exportHasEverything: parts.every((part) => page.includes(part)) && !/<script/i.test(page),
    plainExportHasNoStyles:
      plain.includes("The footnote") && plain.includes("<svg") && !plain.includes("<style>\n"),
    convertedDiagramIsSharp: await isSharp(converted),
    convertedNotesAndMath: converted.includes("doc-noteref") && converted.includes("\\(x^2\\)"),
    exportedDiagramFollowsTheme: /<svg[^>]*var\(--md-/.test(page),
    folderIsListed: listing?.entries.some(({ name }) => name === session.document.name) ?? false,
    imagesLoaded: [...seen.values()].every(Boolean),
    sourceShowsMarkdown,
    editorOutlivesSidebar,
    sidebarStartsClosed,
    numbersLines,
    fontsAreListed: fonts.length > 0 && codeFonts.length > 0,
    blockLinksFollow,
    cursorSteady: jumps.length === 0,
    themeSwitchesAtOnce: themeSwitches.length === 0,
    textGrowsWithWindow,
    textUnchanged: editor.text === before,
    documentsCannotRunCode: !hostile.some(canRun),
    userStylesApply:
      getComputedStyle(document.documentElement).getPropertyValue("--smoke").trim() === "on",
    settingsReloadFromDisk:
      session.config.revision !== revision && session.config.settings.fontSize === 19,
  };
  return {
    failures: Object.entries(passed)
      .filter(([, ok]) => !ok)
      .map(([name]) => name),
    document: session.document.name,
    dark: session.dark,
    engine: navigator.userAgent,
    paper: getComputedStyle(document.body).backgroundColor,
    images: Object.fromEntries(seen),
    fonts: fonts.length,
    codeFonts,
    cursorJumps: jumps,
    fontLists,
    themeSwitches,
    notice: session.notice?.text ?? null,
  };
}
