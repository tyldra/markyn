// The page of the Mac's Quick Look preview. src-tauri/quicklook/Preview.swift shows it and answers
// its addresses, which are the ones src-tauri/src/protocol.rs answers in the app.
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/hanken-grotesk/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import { defaultSettings, type Settings } from "./config";
import { exportPage } from "./export";

/** What Preview.swift says about the file and the choices made in the app. */
interface Preview {
  readonly text: string;
  readonly name: string;
  readonly dir: string;
  readonly settings: Partial<Settings>;
  readonly userThemes: readonly string[];
  readonly hasUserCSS: boolean;
}

declare global {
  interface Window {
    readonly webkit?: {
      readonly messageHandlers: { readonly done: { postMessage(it: string): void } };
    };
  }
}

const mediaBase = location.origin === "null" ? "markyn://localhost" : location.origin;

async function show(): Promise<void> {
  const response = await fetch(`${mediaBase}/document`);
  const { text, name, dir, userThemes, hasUserCSS, ...preview }: Preview = await response.json();
  const settings: Settings = { ...defaultSettings, ...preview.settings };
  const page = await exportPage({
    text,
    name,
    config: {
      settings: {
        ...settings,
        fontFamily: settings.fontFamily ?? "Hanken Grotesk Variable",
        codeFontFamily: settings.codeFontFamily ?? "JetBrains Mono Variable",
      },
      userThemes,
      iconFiles: [],
      hasUserCSS,
      keymap: {},
      revision: 0,
      problems: [],
    },
    context: {
      dir,
      remoteImages: settings.remoteImages,
      mediaBase,
      mdx: /\.mdx$/i.test(name),
    },
  });
  const drawn = new DOMParser().parseFromString(page, "text/html");
  document.head.append(...drawn.head.querySelectorAll("style"));
  document.body.replaceChildren(...drawn.body.childNodes);
  await document.fonts.ready;
}

show().then(
  () => window.webkit?.messageHandlers.done.postMessage(""),
  (error: unknown) => window.webkit?.messageHandlers.done.postMessage(String(error)),
);
