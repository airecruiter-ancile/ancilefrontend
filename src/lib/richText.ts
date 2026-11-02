import DOMPurify from 'dompurify';

/**
 * Rich text for the Form Builder's Paragraph field. The content lives in the
 * field's `label` (a TEXT column) as HTML; paragraphs saved before rich text
 * existed are plain text, so every reader goes through `isRichHtml` first.
 *
 * The HTML is shown to clients on the public onboarding form, so it is
 * sanitized on every render (and on upload) against a small allowlist —
 * formatting only, no scripts, images, iframes, forms or arbitrary styling.
 */

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4',
  'ol', 'ul', 'li', 'a', 'blockquote', 'hr', 'span', 'div',
];
const ALLOWED_ATTR = ['href', 'target', 'rel', 'style', 'start', 'type'];
const ALLOWED_TEXT_ALIGN = new Set(['left', 'center', 'right', 'justify']);

const RICH_TAG_PATTERN = /<\/?(p|br|strong|b|em|i|u|s|h[1-6]|ol|ul|li|a|blockquote|hr|div|span)\b[^>]*>/i;

export function isRichHtml(value: string): boolean {
  return RICH_TAG_PATTERN.test(value);
}

/** Allowlist-sanitizes HTML; keeps only `text-align` from inline styles and
 * forces links to open in a new tab without an opener. */
export function sanitizeRichHtml(html: string): string {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    RETURN_DOM_FRAGMENT: true,
  });
  fragment.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
    const align = el.style.textAlign;
    el.removeAttribute('style');
    if (ALLOWED_TEXT_ALIGN.has(align)) el.style.textAlign = align;
  });
  fragment.querySelectorAll('a').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Legacy plain-text paragraph → HTML, one `<p>` per line, for the editor. */
export function plainTextToHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
}

/** Single-line plain-text summary (canvas cards, list previews). */
export function richTextToPlain(value: string): string {
  if (!isRichHtml(value)) return value;
  const container = document.createElement('div');
  container.innerHTML = sanitizeRichHtml(value.replace(/<\/(p|h[1-6]|li|div)>|<br\s*\/?>/gi, '$& '));
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Body content of an uploaded .html document, sanitized. */
export function htmlDocumentToRichHtml(documentHtml: string): string {
  const parsed = new DOMParser().parseFromString(documentHtml, 'text/html');
  return sanitizeRichHtml(parsed.body.innerHTML);
}

/** An editor that only holds empty paragraphs counts as no content. */
export function isEmptyRichHtml(html: string): boolean {
  return richTextToPlain(html).length === 0;
}
