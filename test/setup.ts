import { readFileSync } from "node:fs";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { plugin } from "bun";
import { compileModule } from "svelte/compiler";

GlobalRegistrator.register();

const typescript = new Bun.Transpiler({ loader: "ts", target: "browser" });
plugin({
  name: "runes",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.ts$/ }, ({ path }) => {
      const source = typescript.transformSync(readFileSync(path, "utf8"));
      const { js } = compileModule(source, { filename: path, generate: "client" });
      return { contents: js.code, loader: "js" };
    });
  },
});
