---
title: Garden app
status: in progress
owner: Sample person
due: 2027-02-26
tags: [planning, app]
approved: false
---

# Garden app

A sample plan. The project and its numbers are made up.

[TOC]

## Goal

Help people remember *when* to water each plant, with **one** reminder a day.

> [!IMPORTANT]
> The first version works without an account.

## Timeline

```mermaid
gantt
  dateFormat YYYY-MM-DD
  tickInterval 1week
  section Design
  Sketches   :done, a, 2027-01-04, 5d
  Prototype  :active, b, after a, 8d
  section Build
  Reminders  :c, after b, 12d
  Test       :d, after c, 6d
```

## Tasks

- [x] Draw the main screens
- [x] Choose the plants for the first list
- [ ] Build reminders
  - [x] One a day
  - [ ] Quiet on holidays
- [ ] Try it with five people

## Budget

| Item | Hours | Rate | Cost |
| :--- | ---: | ---: | ---: |
| Design | 24 | $40 | $960 |
| Build | 60 | $50 | $3,000 |
| Testing | 12 | $40 | $480 |
| **Total** | **96** | | **$4,440** |

## Risks

> [!WARNING]
> Reminders depend on a permission people often refuse.

<details>
<summary>What we do then</summary>

1. Show the plants to water when the app opens.
2. Ask again only from the settings.

</details>
