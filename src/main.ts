import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/hanken-grotesk/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles/base.css";
import "./styles/document.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { host } from "./bridge";
import { Session } from "./session.svelte";

const target = document.getElementById("app");
if (!target) throw new Error("index.html has no #app");
// Read now, so the first code or italic text does not change its letters once shown.
for (const font of ['1em "JetBrains Mono Variable"', 'italic 1em "Hanken Grotesk Variable"']) {
  document.fonts.load(font).catch(() => {});
}
const session = new Session(await host.start());
mount(App, { target, props: { session } });
await session.reveal();
