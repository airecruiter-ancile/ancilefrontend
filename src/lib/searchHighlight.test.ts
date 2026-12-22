import { afterEach, describe, expect, it } from 'vitest';

import { findMatchRanges, isSearchInput, resultRootsFor } from './searchHighlight';

// 2026-12-22: a search's matches are marked yellow in its results, app-wide.

afterEach(() => {
  document.body.innerHTML = '';
});

describe('search highlight', () => {
  it('finds every match, case-insensitively, across the results', () => {
    document.body.innerHTML = `
      <table><tbody>
        <tr><td>Test Company 16</td><td>P&amp;D Regular Package</td></tr>
        <tr><td>test company tenant 1</td><td><span>AI Recruiting</span></td></tr>
      </tbody></table>`;
    const ranges = findMatchRanges([document.querySelector('tbody')!], 'test comp');
    expect(ranges.map((r) => r.toString())).toEqual(['Test Comp', 'test comp']);
  });

  it('several matches in one text, numbers too', () => {
    document.body.innerHTML = '<ul role="list"><li>INV-000039 · 39 days</li></ul>';
    const ranges = findMatchRanges([document.querySelector('ul')!], '39');
    expect(ranges).toHaveLength(2);
  });

  it('nothing for an empty search, and never inside a form field', () => {
    document.body.innerHTML =
      '<div role="listbox"><input value="acme" /><button>Acme Corp</button></div>';
    const root = document.querySelector('[role="listbox"]')!;
    expect(findMatchRanges([root], '  ')).toEqual([]);
    expect(findMatchRanges([root], 'acme').map((r) => r.toString())).toEqual(['Acme']);
  });

  it('knows a search box by its type, placeholder or label', () => {
    const box = (html: string) => {
      document.body.innerHTML = html;
      return document.querySelector('input');
    };
    expect(isSearchInput(box('<input type="search" />'))).toBe(true);
    expect(isSearchInput(box('<input placeholder="Search clients" />'))).toBe(true);
    expect(isSearchInput(box('<input aria-label="Search invoices" />'))).toBe(true);
    expect(isSearchInput(box('<input placeholder="Email" />'))).toBe(false);
  });

  it("marks a page search's tables, and a dropdown search's own list", () => {
    document.body.innerHTML = `
      <main>
        <h1>Clients</h1>
        <input id="page" type="search" />
        <table><tbody><tr><td>Acme</td></tr></tbody></table>
      </main>
      <div data-radix-popper-content-wrapper>
        <input id="picker" type="search" />
        <div role="listbox"><button>Acme</button></div>
      </div>`;
    expect(resultRootsFor(document.getElementById('page')!).map((el) => el.tagName)).toEqual([
      'TBODY',
    ]);
    expect(resultRootsFor(document.getElementById('picker')!).map((el) => el.getAttribute('role'))).toEqual([
      'listbox',
    ]);
  });
});
