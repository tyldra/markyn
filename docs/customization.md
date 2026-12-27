# Customize Markyn

Press `⌘,` (`Ctrl+,` on Windows and Linux) for the settings: the look, editing, files, shortcuts and
your own styles. The button at the right of the title bar changes the look beside your text.

Every choice is kept in plain files in one folder, where you can also add themes, styles and icons.
**Open customization folder**, under **Your own styles**, shows it:

| System | Folder |
| --- | --- |
| macOS | `~/Library/Application Support/Markyn` |
| Windows | `%APPDATA%\Markyn` |
| Linux | `~/.config/Markyn` |

```
settings.json     choices, the same ones the settings write
keymap.json       your shortcuts
user.css          styles on top of any theme
themes/*.css      your own themes
icons/*.svg       your own icons
recent.json       the files and folders opened last
updates.json      when Markyn last looked for a new version
```

The first time you open it there, Markyn adds a `user.css` that lists what you can change and an
example theme. Neither does anything until you edit it or pick it.

Every file is optional. Changes apply as you save. A mistake in a file is reported in the window,
and the rest keeps working.

## Settings

| Key | Default | Values |
| --- | --- | --- |
| `appearance` | `"system"` | `"system"`, `"light"`, `"dark"` |
| `lightTheme`, `darkTheme` | `"markyn-light"`, `"markyn-dark"` | A theme's file name without `.css`, yours or [a built-in one](../public/themes) |
| `fontFamily`, `codeFontFamily` | `null` | Any installed font, or several with commas; `null` is the theme's |
| `headingFontFamily` | `null` | The same; `null` follows the text |
| `fontSize` | `null` | 8 to 48; `null` grows with the window |
| `lineHeight` | `1.65` | 1 to 3 |
| `pageFit` | `"auto"` | `"auto"`: grows with the window. `"fixed"`: `pageWidth`. `"full"`: the whole window |
| `pageWidth` | `740` | 320 to 4000, for a fixed page |
| `lineThickness` | `1` | 0 to 6, in pixels: the lines beside panels and numbers, and in tables and cards |
| `corners` | `100` | 0 to 300, in percent: `0` is square |
| `iconThickness` | `100` | 25 to 300, in percent |
| `showSymbols` | `"cursor"` | `"cursor"`: near the cursor. `"line"`: on the whole line |
| `lineNumbers` | `false` | |
| `spellcheck` | `true` | |
| `autosave` | `false` | `true` saves a document that has a file a moment after you stop typing |
| `tabSize` | `4` | 1 to 16 |
| `remoteImages` | `true` | `false` never loads images from the web |
| `textFiles` | `false` | `true` shows `.txt` files in folders, beside the Markdown ones |
| `checkForUpdates` | `true` | `false` looks for a new version only when you ask |
| `updateAutomatically` | `true` | `false` asks before it gets a new version. apt and dnf copies always ask |
| `imageFolder` | `"assets"` | Where pasted and dropped images are saved, beside the document |

## Themes

A theme can change the whole look of the window, not only its colors. The **blueprint** theme that
comes with the folder shows how far: its fonts, sizes, lines, numbers, panels, tables and an icon are
all its own. Copy it, or start small. Save this as `themes/paper.css`, then pick **paper** in
the settings. Properties you leave out have no value, so start from a copy of a
[built-in theme](../public/themes).

```css
:root {
  --md-paper: #fdfdfc;
  --md-text: #1c232b;
  --md-accent: #1b8071;
}
```

A theme can also set these. Those you leave out keep the look they have now:

| Property | What it changes |
| --- | --- |
| `--md-font`, `--md-heading-font`, `--md-code-font` | Fonts |
| `--md-size`, `--md-leading`, `--md-width` | Text size, line spacing and page width, before they grow with the window |
| `--md-grow` | How far they grow: `0px` is not at all |
| `--ui-font` | The font of the panels, title bar and settings |
| `--ui-side`, `--ui-title-bar` | Behind the side panels and the title bar |
| `--ui-hover`, `--ui-selected`, `--ui-selected-text` | The file under the mouse and the one that is open |
| `--md-line-width` | Every thin line: panels, numbers, tables, cards, dividers |
| `--md-bar-width` | The bar beside a quote or alert |
| `--md-corners` | How round everything is: `0` is square, `2` is twice as round |
| `--md-icon-weight` | How bold icons are drawn: `1.5` is half as bold again |
| `--md-cursor`, `--md-cursor-width` | The cursor |
| `--md-number`, `--md-number-font`, `--md-number-size`, `--md-number-weight` | Line numbers |
| `--md-number-active`, `--md-number-active-paper` | The number of the line you are in, and what is behind it |
| `--md-number-line`, `--md-number-line-width` | The line beside the numbers |
| `--md-find` | Search matches |
| `--md-inline-code` | `code` in a line |

A size or thickness goes to the theme while the settings have its default; one you change there goes
before the theme's. A few rules, such as the space around headings, need `!important`.

## Your own styles

`user.css` goes on top of whichever theme is on. Both take the same properties and any other CSS.
These are the parts of the window:

| Part | Selector |
| --- | --- |
| Title bar | `#title-bar` |
| Files and outline | `#sidebar` |
| Look panel | `#look` |
| Settings | `#settings` |
| Commands, files and recent lists | `#palette` |
| Find and replace | `#find` |
| Messages | `#notice` |
| Line numbers | `.md-number`, `.md-number-active` |
| Text | `.md-h1`, `.md-quote`, `.md-fence` and the others in [`document.css`](../src/styles/document.css) |

```css
#sidebar {
  width: 280px;
}
#title-bar .counts {
  visibility: hidden;
}
```

## Icons

An SVG file in `icons/` takes the place of the icon with its name: `icons/find.svg` is the new Find
icon. It is drawn in one color, that of the text around it. Exported pages keep Markyn's own icons.

| Where | Names |
| --- | --- |
| Title bar | `sidebar`, `find`, `commands`, `look` |
| Files | `new-file`, `folder`, `file` (empty unless you add one) |
| Lists that open | `open-list` |
| Find bar | `find-previous`, `find-next`, `find-close`, `find-expand` |
| Alerts | `alert-note`, `alert-tip`, `alert-important`, `alert-warning`, `alert-caution` |
| Properties | `property-text`, `property-list`, `property-date`, `property-flag`, `property-other`, `property-add`, `property-remove` |
| Tables | `table-align-left`, `table-align-center`, `table-align-right`, `table-row-below`, `table-column-right`, `table-delete-row`, `table-delete-column`, `table-add-row`, `table-add-column` |
| The `/` menu | `insert-` and the command: `insert-table`, `insert-heading1`, `insert-bullet-list` |

In CSS, `svg[data-icon]` is every icon and `svg[data-icon="find"]` is one.

## Shortcuts

Click a shortcut in the settings and press the new keys, or edit `keymap.json`, which maps a command
to a key. `Mod` is Command on a Mac and Control elsewhere; an empty
string removes a shortcut.

```json
{
  "view.toggleSource": "Mod-e",
  "format.strikethrough": ""
}
```

| Command | Default |
| --- | --- |
| `app.checkUpdates` | none |
| `app.settings` | `Mod-,` |
| `app.look` | none |
| `app.configFolder` | none |
| `app.palette` | `Mod-Shift-p` |
| `file.new` | `Mod-n` |
| `file.open` | `Mod-o` |
| `file.openFolder` | none |
| `file.openRecent` | `Mod-r` |
| `file.clearRecent` | none |
| `file.quickOpen` | `Mod-Shift-o` |
| `file.close` | `Mod-w` |
| `file.save` | `Mod-s` |
| `file.saveAs` | `Mod-Shift-s` |
| `file.saveAll` | `Mod-Alt-s` |
| `file.duplicate` | none |
| `file.rename` | none |
| `file.moveTo` | none |
| `file.reveal` | none |
| `file.revert` | none |
| `file.exportPdf` | none |
| `file.exportHtml` | none |
| `file.exportPlain` | none |
| `file.exportDocx` | none |
| `file.exportOdt` | none |
| `file.exportRtf` | none |
| `file.exportEpub` | none |
| `file.exportLatex` | none |
| `file.exportRst` | none |
| `file.exportMediawiki` | none |
| `file.exportTextile` | none |
| `file.exportAgain` | `Ctrl-Mod-e` |
| `file.print` | `Mod-p` |
| `file.trash` | none |
| `edit.undo` | `Mod-z` |
| `edit.redo` | `Mod-Shift-z` |
| `edit.cut` | `Mod-x` |
| `edit.copy` | `Mod-c` |
| `edit.paste` | `Mod-v` |
| `edit.selectAll` | `Mod-a` |
| `edit.find` | `Mod-f` |
| `edit.findNext` | `Mod-g` |
| `edit.findPrevious` | `Mod-Shift-g` |
| `paragraph.text` | `Mod-0` |
| `paragraph.heading1` | `Mod-1` |
| `paragraph.heading2` | `Mod-2` |
| `paragraph.heading3` | `Mod-3` |
| `paragraph.heading4` | `Mod-4` |
| `paragraph.heading5` | `Mod-5` |
| `paragraph.heading6` | `Mod-6` |
| `paragraph.quote` | `Mod-Alt-q` |
| `paragraph.alert` | none |
| `paragraph.bulletList` | `Mod-Alt-u` |
| `paragraph.orderedList` | `Mod-Alt-o` |
| `paragraph.taskList` | `Mod-Alt-x` |
| `paragraph.codeBlock` | `Mod-Alt-c` |
| `paragraph.table` | `Mod-Alt-t` |
| `paragraph.math` | `Mod-Alt-b` |
| `paragraph.diagram` | `Mod-Alt-d` |
| `paragraph.details` | none |
| `paragraph.contents` | none |
| `paragraph.properties` | none |
| `paragraph.rule` | `Mod-Alt--` |
| `format.bold` | `Mod-b` |
| `format.italic` | `Mod-i` |
| `format.underline` | `Mod-u` |
| `format.code` | `` Ctrl-` `` |
| `format.strikethrough` | `` Ctrl-Shift-` `` |
| `format.highlight` | none |
| `format.math` | `Mod-Alt-m` |
| `format.link` | `Mod-k` |
| `format.footnote` | none |
| `format.image` | `Mod-Shift-i` |
| `table.rowBelow` | none |
| `table.columnRight` | none |
| `table.deleteRow` | none |
| `table.deleteColumn` | none |
| `table.alignLeft` | none |
| `table.alignCenter` | none |
| `table.alignRight` | none |
| `view.toggleSource` | `Mod-/` |
| `view.toggleFiles` | `Mod-Shift-e` |
| `view.toggleOutline` | `Mod-Shift-l` |
| `view.toggleFocus` | `F8` |
| `view.toggleTypewriter` | `F9` |
