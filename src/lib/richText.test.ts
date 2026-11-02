import { describe, expect, it } from 'vitest';

import {
  htmlDocumentToRichHtml,
  isEmptyRichHtml,
  isRichHtml,
  plainTextToHtml,
  richTextToPlain,
  sanitizeRichHtml,
} from './richText';

describe('richText', () => {
  it('tells legacy plain text from HTML', () => {
    expect(isRichHtml('Some intro copy\nsecond line')).toBe(false);
    expect(isRichHtml('Price < 10 and > 5')).toBe(false);
    expect(isRichHtml('<ol><li>Term</li></ol>')).toBe(true);
  });

  it('keeps headings, numbered lists and bold text', () => {
    const html = '<h3>Terms</h3><ol><li><p><strong>Termination</strong></p><p>Ten days notice.</p></li></ol>';
    expect(sanitizeRichHtml(html)).toBe(html);
  });

  it('strips scripts, event handlers, images, iframes and javascript: links', () => {
    const dirty =
      '<p onclick="alert(1)">Hi<script>alert(1)</script></p><img src=x onerror="alert(1)">' +
      '<iframe src="https://evil.example"></iframe><a href="javascript:alert(1)">x</a>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).not.toMatch(/script|onclick|onerror|<img|<iframe|javascript:/i);
    expect(clean).toContain('<p>Hi</p>');
  });

  it('keeps only text-align from inline styles and hardens links', () => {
    const clean = sanitizeRichHtml(
      '<p style="text-align: center; position: fixed; color: red">Centered</p><a href="https://example.com">site</a>',
    );
    expect(clean).toContain('<p style="text-align: center;">Centered</p>');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it('takes only the sanitized body of an uploaded HTML document', () => {
    const doc =
      '<!doctype html><html><head><title>T</title><style>body{}</style><script>x()</script></head>' +
      '<body><h2>Agreement</h2><p>Body</p></body></html>';
    expect(htmlDocumentToRichHtml(doc)).toBe('<h2>Agreement</h2><p>Body</p>');
  });

  it('converts legacy plain text to escaped paragraphs', () => {
    expect(plainTextToHtml('a < b\nline two')).toBe('<p>a &lt; b</p><p>line two</p>');
  });

  it('summarises HTML as single-line text and detects empty editor output', () => {
    expect(richTextToPlain('<h3>Terms</h3><ol><li>One</li><li>Two</li></ol>')).toBe('Terms One Two');
    expect(isEmptyRichHtml('<p></p>')).toBe(true);
    expect(isEmptyRichHtml('<p>x</p>')).toBe(false);
  });
});
