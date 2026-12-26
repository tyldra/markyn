const generic =
  /^(?:-apple-system|system-ui|ui-(?:serif|sans-serif|monospace|rounded)|serif|sans-serif|monospace)$/i;

/** A font setting as CSS: one name or several with commas, quoted so that any name works. */
export function fontStack(value: string): string {
  return value
    .split(",")
    .map((name) => name.replace(/["'\\<>\n]/g, "").trim())
    .filter(Boolean)
    .map((name) => (generic.test(name) ? name : `"${name}"`))
    .join(", ");
}

/** Fonts whose letters are pictures cannot show their own name. */
export const isPictorial = (name: string): boolean =>
  /dingbats|webdings|wingdings|symbol|emoji|braille|icon|ornaments/i.test(name);

const widths = new Map<string, boolean>();

/**
 * The fonts whose letters are all equally wide, as code needs. Measured in the page, as WebKit
 * keeps the fonts a person installed from a canvas.
 */
export function monospaced(names: readonly string[]): string[] {
  measure(names);
  return names.filter((name) => widths.get(name));
}

/** Measures a few at a time, as each font is read from disk and the window has to stay quick. */
export async function measureFonts(names: readonly string[]): Promise<void> {
  for (let from = 0; from < names.length; from += 12) {
    measure(names.slice(from, from + 12));
    await new Promise((resolve) => setTimeout(resolve));
  }
}

function measure(names: readonly string[]): void {
  const unknown = names.filter((name) => !widths.has(name));
  if (unknown.length > 0) {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font-size:32px";
    const samples = unknown.map((name) => {
      const pair = ["iiii", "MMMM"].map((text) => {
        const sample = document.createElement("span");
        sample.style.cssText = "position:absolute";
        sample.style.fontFamily = `${fontStack(name)}, sans-serif`;
        sample.textContent = text;
        return sample;
      });
      box.append(...pair);
      return { name, pair };
    });
    document.body.append(box);
    for (const { name, pair } of samples) {
      const [narrow = 0, wide = 0] = pair.map((sample) => sample.getBoundingClientRect().width);
      widths.set(name, !isPictorial(name) && narrow > 0 && Math.abs(narrow - wide) < 0.5);
    }
    box.remove();
  }
}
