import { iconMarkup } from "../icons";

/** GitHub's five kinds of alert. */
export const alerts: Readonly<Record<string, string>> = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
};

const icons: Readonly<Record<string, string>> = {
  NOTE: '<circle cx="8" cy="8" r="6"/><path d="M8 7.5V11M8 5.2v.1"/>',
  TIP: '<path d="M5.8 10.6a4.2 4.2 0 1 1 4.4 0v1.2H5.8zM6.5 14h3"/>',
  IMPORTANT: '<path d="M2.5 3h11v8H8.4l-2.9 2.6V11h-3zM8 5v2.6M8 9.2v.1"/>',
  WARNING: '<path d="M8 2.3 14.2 13H1.8zM8 6.3v3.1M8 11.1v.1"/>',
  CAUTION: '<path d="M5.4 2h5.2L14 5.4v5.2L10.6 14H5.4L2 10.6V5.4zM8 5v3.6M8 10.7v.1"/>',
};

export function alertTitle(kind: string): HTMLElement {
  const element = document.createElement("span");
  element.className = "md-alert-title";
  element.innerHTML = iconMarkup(`alert-${kind.toLowerCase()}`, icons[kind] ?? "<g/>");
  element.append(alerts[kind] ?? "");
  return element;
}
