# Code

The name after the backticks chooses the colors. Type ``` and the first letters of a language to pick one. Point at a block to copy it.

```python
from dataclasses import dataclass

@dataclass
class Note:
    title: str
    words: int = 0  # counted on save

def longest(notes: list[Note]) -> Note:
    return max(notes, key=lambda note: note.words)
```

```rust
/// Reads a file, or says why it cannot.
fn read(path: &Path) -> Result<String, Error> {
    let text = std::fs::read_to_string(path)?;
    Ok(text.trim_end().to_owned())
}
```

```swift
struct NoteView: View {
    @State private var title = "Untitled"
    var body: some View { TextField("Title", text: $title) }
}
```

```go
func Count(words []string) map[string]int {
	seen := make(map[string]int)
	for _, word := range words {
		seen[word]++
	}
	return seen
}
```

```sql
SELECT title, COUNT(*) AS links
FROM notes JOIN links ON links.note = notes.id
WHERE updated > '2026-12-01'
GROUP BY title ORDER BY links DESC;
```

```css
.note { color: var(--md-text); padding: 1rem 2em; }
```

```json
{ "appearance": "system", "fontSize": 17, "lineNumbers": true }
```

```yaml
theme: markyn-dark
lineNumbers: true
```

```sh
bun run demo   # opens this folder on a copy
```

```html
<p align="center"><img src="images/day.svg" alt="Hills"></p>
```

```
No language, no colors.
```
