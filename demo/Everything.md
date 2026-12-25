---
title: Everything
tags: [demo, reference]
updated: 2026-12-23
pinned: true
aliases:
  - Every element
  - Kitchen sink
author: { name: Sample, role: Writer }
---

# Every element, once

[TOC]

Plain text with **bold**, *italic*, ***both***, ~~struck out~~, `inline code`, ==highlighted== and [a link](https://commonmark.org "CommonMark"). Water is H~2~O and area is m^2^. A bare address such as https://example.com works, and so does <hello@example.com>. A reference [works too][spec], and a note sits at the foot of the page.[^1] Emoji by name :rocket: and as they are 🚀. Escaped \*stars\* stay stars, &copy; is a sign.

This line ends with two spaces,  
so this one starts below it.

[spec]: https://spec.commonmark.org

## Properties

The block at the top of this page holds its properties. They work further down as well:

---
type: agenda
status: draft
due: 2027-01-15
---

## Second level

### Third level

#### Fourth level

##### Fifth level

###### Sixth level

## Quotes

> A quote on one line.

> A longer quote that runs over more than one line, so its bar and its spacing can be judged beside the text around it.
>
> A second paragraph with **bold** and `code`.
>
> > A quote inside the quote.
>
> - A list inside it
> - With two items
>   - One of them nested

> [!NOTE]
> Useful information that people should know, even when skimming.

> [!TIP]
> Helpful advice for doing things better.

> [!IMPORTANT]
> Key information people need to reach their goal.

> [!WARNING]
> Urgent information that needs attention now.

> [!CAUTION]
> Advises about risks of an action.

## Lists

- First
- Second, long enough to wrap onto another line so that the text below lines up with the text above and not with the bullet
  - Nested
    - Deeper
      - Deepest
- Third

1. One
2. Two
   1. Two, one
   2. Two, two
10. Ten

- [x] Done
- [ ] To do
  - [ ] Nested to do

- A loose item

  With a second paragraph.

- Another loose item

  ```sh
  echo "code in a list"
  ```

## Code

```ts
// A comment
interface Point { readonly x: number; y?: string }
export async function load(url: string): Promise<Point[]> {
  const response = await fetch(`${url}?limit=${20}`);
  return response.ok ? response.json() : [];
}
```

```diff
- the old line
+ the new line
```

    Indented code

## Tables

| Feature | Typora | Markyn | Price |
| :--- | :---: | :---: | ---: |
| **Bold** cell | Yes | `yes` | $1.00 |
| A [link](https://example.com) | No | ~~no~~ Yes | $10.50 |
| A longer cell with enough words in it to wrap when the page is narrow | Yes | Yes | $100.00 |

- A table in a list

  | Left | Right |
  | --- | --- |
  | one | two |

## Pictures and HTML

![Hills by day](images/day.svg)

<details>
<summary>More, hidden until you open it</summary>

Hidden **text**.

</details>

Press <kbd>⌘</kbd> <kbd>/</kbd> to switch. H<sub>2</sub>O and x<sup>2</sup>, <mark>marked</mark>.

<dl><dt>Term</dt><dd>Its meaning</dd></dl>

---

Text after a rule.

[^1]: The note itself, with **bold** and a [link](https://example.com).
