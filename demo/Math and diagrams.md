# Math and diagrams

Write math between dollar signs, such as $e^{i\pi} + 1 = 0$, and put bigger formulas on lines of their own. Click one to edit it, with the result below as you type.

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

Prices such as $5 and $10 stay as they are.

## Diagrams

```mermaid
flowchart LR
  Write --> Preview{Looks right?}
  Preview -- yes --> Save
  Preview -- no --> Write
```

```mermaid
sequenceDiagram
  participant You
  participant Markyn
  You->>Markyn: Type a cell
  Markyn-->>You: Only that cell changes
```

| Formula | Name |
| --- | --- |
| $a^2 + b^2 = c^2$ | Pythagoras |
| $E = mc^2$ | Einstein |

$$
\begin{aligned}
\nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \times \mathbf{B} &= \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}
\end{aligned}
$$

$$
A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}, \quad \det A = -2
$$

## More kinds of diagram

```mermaid
classDiagram
  class Document {
    +String text
    +save()
  }
  class Editor
  Editor --> Document : shows
```

```mermaid
stateDiagram-v2
  [*] --> Saved
  Saved --> Changed: type
  Changed --> Saved: save
```

```mermaid
erDiagram
  FOLDER ||--o{ FILE : holds
  FILE ||--o{ HEADING : has
```

```mermaid
gantt
  dateFormat YYYY-MM-DD
  section Writing
  Draft  :done, a, 2027-01-04, 5d
  Review :active, b, after a, 4d
  section Release
  Publish :c, after b, 2d
```

```mermaid
pie title Sample hours
  "Writing" : 6
  "Reading" : 3
  "Editing" : 2
```

```mermaid
mindmap
  root((Page))
    Text
      Headings
      Lists
    Media
      Pictures
      Diagrams
```

```mermaid
timeline
  title A sample week
  Monday : Plan
  Wednesday : Write
  Friday : Publish
```

```mermaid
gitGraph
  commit
  branch draft
  commit
  commit
  checkout main
  merge draft
```
