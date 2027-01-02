import { afterEach, expect, spyOn, test } from "bun:test";
import { host, type Start } from "../src/bridge";
import { defaultSettings } from "../src/config";
import { Session } from "../src/session.svelte";

const start: Start = {
  document: { text: "Text", name: "note.md", dir: "/notes" },
  config: {
    settings: defaultSettings,
    userThemes: [],
    iconFiles: [],
    hasUserCSS: false,
    keymap: {},
    revision: 0,
    problems: [],
  },
  platform: "macos",
  mediaBase: "",
  folder: false,
  version: "1.0.0",
  update: { kind: "idle" },
  updateFound: false,
  replaced: null,
  updatesItself: true,
  manager: null,
  smoke: false,
};
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const clean of cleanups.splice(0)) clean();
});

function open(changed: Partial<Start> = {}) {
  const session = new Session({ ...start, ...changed });
  const calls: string[] = [];
  const watch = (name: "updateSettings" | "close" | "keepOpen", answer: () => Promise<unknown>) => {
    const spy = spyOn(host, name).mockImplementation((...values: unknown[]) => {
      calls.push([name, ...values.map((value) => JSON.stringify(value))].join(" "));
      return answer() as Promise<never>;
    });
    cleanups.push(() => spy.mockRestore());
  };
  watch("updateSettings", async () => 1);
  watch("close", async () => {});
  watch("keepOpen", async () => {});
  cleanups.push(session.attach(document.body));
  return { session, calls, watch };
}

/** Longer than closing takes, and shorter than the pause before settings are written. */
const soon = () => new Promise((done) => setTimeout(done, 20));

test("a setting changed just before the window closes is kept", async () => {
  const { session, calls } = open();
  session.updateSettings({ fontSize: 20 });
  session.run("file.close");
  await soon();
  expect(calls).toEqual(['updateSettings {"fontSize":20}', "close"]);
});

test("a window whose settings cannot be written stays open once, and says why", async () => {
  const { session, calls, watch } = open();
  watch("updateSettings", () => Promise.reject("the disk is full"));
  session.updateSettings({ fontSize: 20 });
  session.run("file.close");
  await soon();
  expect(calls).toEqual(['updateSettings {"fontSize":20}', "keepOpen"]);
  expect(session.notice?.text).toBe("Could not close the window: the disk is full");
  session.run("file.close");
  await soon();
  expect(calls.at(-1)).toBe("close");
});

test("what is new shows once after an update, before an offer, and not after going back", async () => {
  const { session } = open({ version: "1.2.0", replaced: "1.1.0", updateFound: true });
  await soon();
  expect(session.news?.from).toBe("1.1.0");
  expect(session.news?.notes?.changes).not.toBeEmpty();
  session.closeNews();
  expect(session.news).toBeNull();
  expect(session.offer).toBe(true);

  const older = open({ version: "1.1.0", replaced: "1.2.0" });
  await soon();
  expect(older.session.news).toBeNull();
});

test("a list of what uninstalling removes that cannot be read is reported", async () => {
  const { session } = open();
  const plan = spyOn(host, "uninstallPlan").mockRejectedValue("no such file");
  cleanups.push(() => plan.mockRestore());
  expect(await session.uninstallPlan()).toBeNull();
  expect(session.notice?.text).toBe("Could not list what would be removed: no such file");
});
