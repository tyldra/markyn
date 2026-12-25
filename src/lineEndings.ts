/**
 * The line separator to give CodeMirror so that text comes back out byte for byte.
 * A file that mixes endings keeps its carriage returns as ordinary characters.
 */
export function lineSeparatorFor(text: string): "\n" | "\r\n" {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  if (crlf === 0) return "\n";
  const lf = text.match(/\n/g)?.length ?? 0;
  const cr = text.match(/\r/g)?.length ?? 0;
  return lf === crlf && cr === crlf ? "\r\n" : "\n";
}
