import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
import { defaultSettings } from "./src/config";

const media: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

/** Stands in for the desktop app when the page runs in a browser: `MARKYN_FILE=x.md bun run dev`. */
function browserHost(): Plugin {
  return {
    name: "markyn-browser-host",
    apply: "serve",
    configureServer(server) {
      const file = process.env.MARKYN_FILE;
      const folder = file ? dirname(file) : ".";
      let current = file ? basename(file) : null;
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (url.pathname === "/__start") {
          const settings = {
            ...defaultSettings,
            ...JSON.parse(process.env.MARKYN_SETTINGS ?? "{}"),
          };
          response.setHeader("content-type", "application/json");
          response.end(
            JSON.stringify({
              document: {
                text: file ? await readFile(file, "utf8") : "",
                name: file ? basename(file) : "Untitled",
                dir: file ? dirname(file) : null,
              },
              config: {
                settings,
                userThemes: [],
                iconFiles: [],
                hasUserCSS: false,
                keymap: {},
                revision: 0,
                problems: [],
              },
              platform: "macos",
              mediaBase: "/__markyn",
              folder: false,
              version: url.searchParams.get("version") ?? "dev",
              update: JSON.parse(
                url.searchParams.get("update") ?? process.env.MARKYN_UPDATE ?? '{"kind":"idle"}',
              ),
              updateFound: url.searchParams.has("update"),
              replaced: url.searchParams.get("replaced"),
              updatesItself: !url.searchParams.has("manager"),
              manager: url.searchParams.get("manager"),
              smoke: false,
            }),
          );
        } else if (["/__list", "/__find", "/__open"].includes(url.pathname)) {
          const path = url.searchParams.get("path") ?? "";
          response.setHeader("content-type", "application/json");
          if (url.pathname === "/__open") {
            current = path;
            const text = await readFile(join(folder, path), "utf8");
            const document = { text, name: basename(path), dir: dirname(join(folder, path)) };
            response.end(JSON.stringify(document));
          } else if (url.pathname === "/__find") {
            const names = await readdir(folder, { recursive: true });
            response.end(JSON.stringify(names.filter((name) => /\.mdx?$/.test(name))));
          } else {
            const children = await readdir(join(folder, path), { withFileTypes: true });
            const entries = children
              .map((child) => ({
                name: child.name,
                path: path ? `${path}/${child.name}` : child.name,
                folder: child.isDirectory(),
              }))
              .filter(({ name, folder }) => folder || /\.mdx?$/.test(name))
              .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
            response.end(JSON.stringify({ root: basename(folder), current, entries }));
          }
        } else if (url.pathname.startsWith("/__markyn/file/")) {
          const path = decodeURIComponent(url.pathname.slice("/__markyn/file".length));
          const type = media[extname(path).toLowerCase()];
          const data = type ? await readFile(path).catch(() => null) : null;
          if (type && data) response.setHeader("content-type", type);
          else response.statusCode = 404;
          response.end(data);
        } else next();
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [svelte(), browserHost()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 5317,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: ["safari18", "chrome120"],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    // scripts/quicklook.sh builds the page of the Mac's preview with this mode.
    ...(mode === "quicklook" ? { rollupOptions: { input: "quicklook.html" } } : {}),
  },
}));
