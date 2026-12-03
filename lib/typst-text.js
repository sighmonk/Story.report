/**
 * Text helpers shared by the Typst templates.
 *
 * User-supplied values (display names, artist names) end up inside Typst markup,
 * so characters that would change the document structure are escaped here.
 */
export function escapeTypstMarkup(text) {
  return String(text).replace(/([\\#$\[\]*_`<>@])/g, '\\$1');
}
