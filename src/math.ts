import type katexModule from "katex";

export interface MathMatch {
  /** Where it ends, counted from its first dollar sign. */
  readonly length: number;
  readonly tex: string;
  readonly display: boolean;
}

/**
 * Math at the start of the text: `$x$` or `$$x$$`. As on GitHub, a dollar sign beside a space
 * or before a digit is money, not math.
 */
export function matchMath(text: string): MathMatch | null {
  const display = /^\$\$((?:[^$\\]|\\[\s\S])+)\$\$/.exec(text);
  if (display?.[1]?.trim()) return { length: display[0].length, tex: display[1], display: true };
  const inline = /^\$((?:[^$\\\s]|\\.)(?:(?:[^$\\\n]|\\.)*(?:[^$\\\s]|\\.))?)\$(?!\d)/.exec(text);
  return inline?.[1] ? { length: inline[0].length, tex: inline[1], display: false } : null;
}

let katex: typeof katexModule | undefined;

async function load(): Promise<typeof katexModule> {
  const [module] = await Promise.all([import("katex"), import("katex/dist/katex.min.css")]);
  katex = module.default;
  return katex;
}

const settings = (display: boolean) =>
  ({ displayMode: display, throwOnError: false, errorColor: "var(--md-caution)" }) as const;

/** Draws a formula, at once when KaTeX is already loaded. Calls back when the size may change. */
export function renderMath(
  element: HTMLElement,
  tex: string,
  display: boolean,
  drawn: () => void = () => {},
): void {
  if (katex) {
    katex.render(tex, element, settings(display));
    return;
  }
  element.textContent = tex;
  load().then(
    (loaded) => {
      loaded.render(tex, element, settings(display));
      drawn();
    },
    () => element.classList.add("md-missing"),
  );
}

/** A formula as MathML, which browsers draw without KaTeX's fonts and styles. */
export async function mathMarkup(tex: string, display: boolean): Promise<string> {
  return (await load()).renderToString(tex, { ...settings(display), output: "mathml" });
}
