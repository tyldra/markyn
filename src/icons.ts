/** The name an icon has in the user's icons folder: "table.alignLeft" is table-align-left. */
export function iconName(id: string): string {
  return id
    .replace(/^(paragraph|format)\./, "insert-")
    .replace(".", "-")
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Draws an icon. Its name lets themes, user.css and the icons folder put another in its place. */
export function iconMarkup(name: string, shapes: string): string {
  const drawing = shapes.startsWith("<") ? shapes : `<path d="${shapes}"/>`;
  return `<svg viewBox="0 0 16 16" aria-hidden="true" data-icon="${name}">${drawing}</svg>`;
}

/** The style sheet that shows the user's pictures as icons, in the color of the text around them. */
export function iconStyles(files: readonly string[], folder: string, revision: number): string {
  return files
    .filter((name) => /^[\w-]+$/.test(name))
    .map(
      (name) => `svg[data-icon="${name}"] {
  background: currentColor;
  mask: url("${folder}/${name}.svg?${revision}") center / contain no-repeat;
}
svg[data-icon="${name}"] > * {
  display: none;
}`,
    )
    .join("\n");
}
