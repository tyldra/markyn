#!/usr/bin/env bun
// Writes the licenses of everything built into Markyn: the Rust crates of every system it is
// released for, and the page's packages with their fonts. scripts/package.sh puts the file in each
// download, as most of these licenses ask that their text goes along with every copy.
//
// Usage: bun scripts/notices.ts <file>     (after: bun install)
//
// It is the same file on every system, so that the two halves of the Mac app stay equal. It fails
// on a license that is not in `accepted`, and on a package whose text it cannot find.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(import.meta.dir, "..");
const targets = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "x86_64-pc-windows-msvc",
  "x86_64-unknown-linux-gnu",
  "aarch64-unknown-linux-gnu",
];

// Licenses that let Markyn ship the code in its own downloads. MPL-2.0 also asks where the source
// is, which the address of each package says.
const accepted = new Set([
  "0BSD",
  "Apache-2.0",
  "Apache-2.0 WITH LLVM-exception",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  "CC0-1.0",
  "CDLA-Permissive-2.0",
  "ISC",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "OFL-1.1",
  "PSF-2.0",
  "Unicode-3.0",
  "Unlicense",
  "Zlib",
]);

export interface Package {
  name: string;
  version: string;
  license: string;
  authors: string;
  address: string;
  texts: string[];
}

/**
 * The licenses to follow out of an expression such as "(MIT OR Apache-2.0) AND Unicode-3.0", or
 * null when it cannot be met with accepted ones.
 */
export function choose(expression: string): string[] | null {
  // Old crates write "MIT/Apache-2.0" for OR.
  const words = expression.replaceAll("/", " OR ").match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  const any = (): string[] | null => {
    let chosen = all();
    while (words[at] === "OR") {
      at++;
      const other = all();
      // MIT is the shortest to follow.
      if (!chosen || (other?.length === 1 && other[0] === "MIT")) chosen = other ?? chosen;
    }
    return chosen;
  };
  const all = (): string[] | null => {
    let chosen = one();
    while (words[at] === "AND") {
      at++;
      const other = one();
      chosen = chosen && other ? [...chosen, ...other] : null;
    }
    return chosen;
  };
  const one = (): string[] | null => {
    if (words[at] === "(") {
      at++;
      const chosen = any();
      if (words[at++] !== ")") throw new Error(`not a license expression: ${expression}`);
      return chosen;
    }
    let name = words[at++] ?? "";
    if (words[at] === "WITH") name += ` WITH ${words[at + 1]}`;
    if (words[at] === "WITH") at += 2;
    return accepted.has(name) ? [name] : null;
  };
  const chosen = any();
  if (at !== words.length) throw new Error(`not a license expression: ${expression}`);
  return chosen;
}

const clean = (text: string) => `${text.replaceAll("\r\n", "\n").trim()}\n`;

function textsIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .filter((file) => file.isFile() && /^(un)?licen[cs]e|^copying|^notice|^ofl/i.test(file.name))
    .map((file) => file.name)
    .sort()
    .map((name) => {
      const text = readFileSync(join(folder, name), "utf8");
      // Vite's file goes on with the packages of its own program, which are not in the page.
      return clean(text.split("\n# Licenses of bundled dependencies")[0] ?? text);
    });
}

interface Crate {
  id: string;
  name: string;
  version: string;
  license: string | null;
  authors: string[];
  source: string | null;
  manifest_path: string;
  targets: { kind: string[] }[];
}
interface Metadata {
  packages: Crate[];
  resolve: {
    root: string;
    nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[];
  };
}

/** The crates in the program, without those that only help to build it. */
function crates(): Package[] {
  const found = new Map<string, Package>();
  for (const target of targets) {
    const run = Bun.spawnSync(
      ["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", target],
      { cwd: join(root, "src-tauri"), stderr: "inherit" },
    );
    if (!run.success) throw new Error(`cargo metadata failed for ${target}`);
    const metadata: Metadata = JSON.parse(run.stdout.toString());
    const packages = new Map(metadata.packages.map((crate) => [crate.id, crate]));
    const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
    const seen = new Set<string>();
    const visit = (id: string) => {
      const crate = packages.get(id);
      if (seen.has(id) || !crate) return;
      seen.add(id);
      // Runs in the compiler.
      if (crate.targets.some(({ kind }) => kind.includes("proc-macro"))) return;
      if (crate.source) {
        found.set(id, {
          name: crate.name,
          version: crate.version,
          license: crate.license ?? "",
          authors: crate.authors.map((author) => author.replace(/ *<.*>/, "")).join(", "),
          address: `https://crates.io/crates/${crate.name}/${crate.version}`,
          texts: textsIn(dirname(crate.manifest_path)),
        });
      }
      for (const { pkg, dep_kinds } of nodes.get(id)?.deps ?? []) {
        if (dep_kinds.some(({ kind }) => kind === null)) visit(pkg);
      }
    };
    visit(metadata.resolve.root);
  }
  return [...found.values()];
}

/** The page's packages, and the two whose own code the build adds to it. */
function pagePackages(): Package[] {
  const found = new Map<string, Package>();
  const folderOf = (name: string, from: string): string => {
    for (let folder = from; ; folder = dirname(folder)) {
      const place = join(folder, "node_modules", name);
      if (existsSync(join(place, "package.json"))) return place;
      if (folder === dirname(folder)) throw new Error(`${name} is not installed: bun install`);
    }
  };
  const visit = (name: string, from: string, deeper = true) => {
    // Types are gone once the page is built.
    if (name.startsWith("@types/")) return;
    const folder = folderOf(name, from);
    const manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    const id = `${name}@${manifest.version}`;
    if (found.has(id)) return;
    found.set(id, {
      name,
      version: manifest.version,
      license: manifest.license ?? "",
      authors: manifest.author?.name ?? manifest.author ?? "",
      address: `https://www.npmjs.com/package/${name}/v/${manifest.version}`,
      texts: textsIn(folder),
    });
    if (deeper) for (const next of Object.keys(manifest.dependencies ?? {})) visit(next, folder);
  };
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const name of Object.keys(manifest.dependencies)) visit(name, root);
  visit("vite", root, false);
  visit("rolldown", folderOf("vite", root), false);
  return [...found.values()];
}

const apache = () => clean(readFileSync(join(root, "LICENSE"), "utf8"));
const mit = (holder: string) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;

/** The whole file. Throws with every package it cannot account for. */
export function notices(packages: Package[]): string {
  const problems: string[] = [];
  const users = new Map<string, string[]>();
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const sorted = packages.toSorted(
    (a, b) => order(a.name, b.name) || order(a.version, b.version) || order(a.address, b.address),
  );
  for (const { name, version, license, authors, address, texts } of sorted) {
    const label = `${name} ${version}`.trim();
    const chosen = license ? choose(license) : null;
    if (!chosen) {
      problems.push(`${label}: "${license}" is not an accepted license`);
      continue;
    }
    // Some packages name their license without its text.
    const found = texts.length
      ? texts
      : chosen.map((wanted) => {
          if (wanted === "MIT") return mit(authors || `the ${name} authors`);
          if (wanted === "Apache-2.0") return apache();
          return packages.find((other) => other.license === wanted && other.texts.length)?.texts[0];
        });
    for (const text of found) {
      if (!text) problems.push(`${label}: no text of ${license}`);
      else users.set(text, [...(users.get(text) ?? []), `${label} (${license})\n  ${address}`]);
    }
  }
  if (problems.length) throw new Error(problems.join("\n"));
  const line = "=".repeat(80);
  const parts = [...users].map(([text, names]) => `${line}\n${names.join("\n")}\n\n${text}`);
  return `Markyn is made with the software below. Each license stands under the packages it covers.
The source of each package is at its address. This file is the same on every system, so it also names
packages that only another system's copy holds.

${parts.join("\n")}`;
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file || process.argv.length > 3) {
    console.error("Usage: bun scripts/notices.ts <file>");
    process.exit(2);
  }
  const rust: Package = {
    name: "Rust standard library",
    version: "",
    license: "MIT OR Apache-2.0",
    authors: "The Rust Project contributors",
    address: "https://github.com/rust-lang/rust",
    texts: [],
  };
  try {
    const packages = [rust, ...crates(), ...pagePackages()];
    const text = notices(packages);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    console.log(`notices.ts: ${packages.length} packages, ${Math.round(text.length / 1024)} KB`);
  } catch (error) {
    console.error(`notices.ts: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
