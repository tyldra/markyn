/** Mermaid diagrams in the colors of the current theme. */
const drawings = new Map<string, string>();
/** Mermaid draws one diagram at a time. */
let queue: Promise<unknown> = Promise.resolve();
let next = 0;

/** The theme's hues, in the order a chart takes them. */
const hues = ["accent", "note", "warning", "important", "tip", "caution"] as const;
const tintStrength = 26;

/** Soft fills for the parts of a chart, and how to write each so that it follows the theme. */
export function tints(scope: Element): { readonly color: string; readonly css: string }[] {
  const style = getComputedStyle(scope);
  const read = (name: string) => style.getPropertyValue(`--md-${name}`).trim();
  const paper = read("paper");
  return hues.map((hue) => ({
    color: mix(read(hue), paper),
    css: `color-mix(in srgb, var(--md-${hue}) ${tintStrength}%, var(--md-paper))`,
  }));
}

/** Mermaid calculates with colors, so it needs plain ones. */
function mix(color: string, paper: string): string {
  const channels = (hex: string) =>
    /^#[0-9a-f]{6}$/i.test(hex)
      ? [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
      : null;
  const top = channels(color);
  const bottom = channels(paper);
  if (!top || !bottom) return color;
  const mixed = top.map((value, index) =>
    Math.round((value * tintStrength + (bottom[index] ?? 0) * (100 - tintStrength)) / 100),
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function chartColors(scope: Element, color: (name: string) => string): Record<string, string> {
  const fills = tints(scope);
  const colors: Record<string, string> = {};
  for (let index = 0; index < 12; index++) {
    const fill = fills[index % fills.length]?.color ?? "";
    const hue = color(hues[index % hues.length] ?? "accent");
    colors[`pie${index + 1}`] = fill;
    colors[`cScale${index}`] = fill;
    colors[`cScaleInv${index}`] = hue;
    colors[`cScaleLabel${index}`] = color("text");
    if (index < 8) {
      colors[`git${index}`] = hue;
      colors[`gitBranchLabel${index}`] = color("paper");
    }
  }
  return {
    ...colors,
    pieStrokeColor: color("paper"),
    pieOuterStrokeColor: color("paper"),
    pieOpacity: "1",
    pieTitleTextSize: "17px",
    pieSectionTextSize: "14px",
    pieLegendTextSize: "14px",
    sectionBkgColor: color("code-paper"),
    sectionBkgColor2: color("code-paper"),
    altSectionBkgColor: color("paper"),
    gridColor: color("line"),
    taskBkgColor: fills[1]?.color ?? "",
    taskBorderColor: fills[1]?.color ?? "",
    activeTaskBkgColor: fills[0]?.color ?? "",
    activeTaskBorderColor: color("accent"),
    doneTaskBkgColor: color("line"),
    doneTaskBorderColor: color("line"),
    critBkgColor: fills[5]?.color ?? "",
    critBorderColor: color("caution"),
    taskTextColor: color("text"),
    taskTextDarkColor: color("text"),
    taskTextOutsideColor: color("text"),
    todayLineColor: color("caution"),
  };
}

function themeVariables(scope: Element): Record<string, string> {
  const style = getComputedStyle(scope);
  const color = (name: string) => style.getPropertyValue(`--md-${name}`).trim();
  return {
    background: color("paper"),
    primaryColor: color("code-paper"),
    primaryTextColor: color("text"),
    primaryBorderColor: color("accent"),
    lineColor: color("muted"),
    textColor: color("text"),
    secondaryColor: color("raised"),
    tertiaryColor: color("paper"),
    noteBkgColor: color("code-paper"),
    noteTextColor: color("text"),
    noteBorderColor: color("line"),
    edgeLabelBackground: color("paper"),
    ...chartColors(scope, color),
  };
}

/** `flat` draws it with a system font, as a picture on its own cannot reach the page's. */
async function draw(code: string, scope: Element, flat = false): Promise<string> {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    // The document is untrusted: no scripts, no click handlers, labels cleaned.
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    themeVariables: themeVariables(scope),
    // The names once, above the lines, are enough.
    sequence: { mirrorActors: false },
    // As wide as the page, so its text is not made smaller to fit.
    gantt: {
      useWidth: 740,
      barHeight: 26,
      barGap: 6,
      fontSize: 13,
      sectionFontSize: 13,
      leftPadding: 88,
      rightPadding: 24,
      topPadding: 40,
      gridLineStartPadding: 30,
      axisFormat: "%b %e",
    },
    fontFamily: flat
      ? "system-ui, -apple-system, 'Segoe UI', sans-serif"
      : getComputedStyle(document.body).fontFamily,
  });
  return (await mermaid.render(`diagram-${next++}`, code)).svg;
}

/** The diagram as SVG. `look` names the theme, as each has drawings of its own. */
function diagramMarkup(code: string, look: number): Promise<string> {
  const key = `${look}\n${code}`;
  const known = drawings.get(key);
  if (known) return Promise.resolve(known);
  const drawing = queue.then(async () => {
    const svg = await draw(code, document.documentElement);
    if (drawings.size > 200) drawings.clear();
    drawings.set(key, svg);
    return svg;
  });
  queue = drawing.catch(() => undefined);
  return drawing;
}

/** A diagram for a page outside the window, in the colors that hold for an element there. */
export function exportDiagram(code: string, scope: Element, flat = false): Promise<string> {
  const drawing = queue.then(() => draw(code, scope, flat));
  queue = drawing.catch(() => undefined);
  return drawing;
}

export function renderDiagram(
  element: HTMLElement,
  code: string,
  look: number,
  drawn: () => void,
): void {
  const known = drawings.get(`${look}\n${code}`);
  if (known) {
    element.innerHTML = known;
    return;
  }
  diagramMarkup(code, look).then(
    (svg) => {
      element.innerHTML = svg;
      drawn();
    },
    (error: unknown) => {
      const note = document.createElement("span");
      note.className = "md-missing";
      const reason = error instanceof Error ? error.message.split("\n")[0] : "";
      note.textContent = code.trim() === "" ? "Empty diagram" : `Diagram not drawn: ${reason}`;
      element.replaceChildren(note);
      drawn();
    },
  );
}
