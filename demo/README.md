# Welcome to Markyn

This page looks finished, but it is plain Markdown. Click **these bold words** and the stars around them appear, in green, only while your cursor is there. Move away and they are gone.

Press **⌘/** (Ctrl+/ on Windows and Linux) to see the whole file as source. Press it again to come back to the same place.

> [!TIP]
> Press **⌘⇧P** for every command, and **⌘,** for the settings.

## Try it

- [x] Open the demo
- [ ] Click a checkbox to change it
- [ ] Put the cursor in this line, press **Return**, and the list goes on
  - Nested items line up
  - However the file indents them
- [ ] Hold **⌘** and click [this link to the second page](Examples/Second%20page.md)
- [ ] On the empty line below, type **/** and choose what to insert




1. Numbered lists
2. Keep their numbers
3. In a straight column

## What is in this folder

Press **⌘⇧E** to show the files at the side, and again to hide them.

| Open this | To see |
| --- | --- |
| [Everything](Everything.md) | Every element Markdown offers, once |
| [Math and diagrams](Math%20and%20diagrams.md) | Formulas and ten kinds of diagram |
| [Code](Code.md) | Colors for many languages |
| [Project plan](Examples/Project%20plan.md) | Properties, tasks, a timeline and tables |
| [Meeting notes](Examples/Meeting%20notes.md) | Several sets of properties in one file |
| [Research notes](Examples/Research%20notes.md) | Footnotes, formulas and quotes |
| [App README](Examples/App%20README.md) | HTML as projects use it on GitHub |

## Links to the web

Hold **⌘** and click a link to open it in your browser. Rest the mouse on one to see its address.

| Site | What it is |
| --- | --- |
| [CommonMark](https://commonmark.org) | The Markdown standard |
| [GitHub Flavored Markdown](https://github.github.com/gfm/) | Tables, tasks and more |
| [Mermaid](https://mermaid.js.org) | The language of the diagrams |
| [KaTeX](https://katex.org) | The formulas |

A bare address works too: https://www.markdownguide.org. So does [a link by name][guide], whose address sits below.

[guide]: https://www.markdownguide.org/basic-syntax/

## A picture that follows light and dark

The file names two pictures, one for each appearance. Switch the appearance in the Look panel, at the right of the title bar, and watch it change.

<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="images/night.svg">
<img src="images/day.svg" alt="Hills under the sun by day and under the moon at night" width="620">
</picture>
</p>

## Tables

Click a cell and type. **Tab** goes to the next one, and the buttons at the edges add rows and columns.

| Shortcut | What it does | Change it in  |
| -------- | ------------ | ------------- |
| ⌘B       | Bold         | `keymap.json` |
| ⌘K       | Link         | `keymap.json` |
| ⌘1 to ⌘6 | Headings     | `keymap.json` |

## Code

```ts
// Colors come from the theme, so your own theme changes them too.
export function greet(name: string): string {
  const time = new Date().getHours() < 12 ? "morning" : "afternoon";
  return `Good ${time}, ${name}`;
}
```

Inline code such as `npm run build` works, and so do <kbd>⌘</kbd> <kbd>K</kbd> keys, ~~struck out~~ text, and _emphasis_.

<details>
<summary>HTML works too, and this part folds</summary>

Even with **Markdown inside**, as on GitHub.

</details>

---

> A quotation keeps its place beside the text, over as many lines as it needs, without shouting.

Everything here is safe to change: the demo runs on a copy.
