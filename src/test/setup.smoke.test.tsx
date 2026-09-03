import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

// form-builder.T01 — proves the Vitest + React Testing Library harness is wired
// end-to-end (jsdom environment, RTL render/query, jest-dom matchers) before any
// form-builder-specific test relies on it.
describe('test harness smoke test', () => {
  it('renders a component and queries it via RTL + jest-dom', () => {
    render(<div>form-builder test harness ready</div>);
    expect(screen.getByText('form-builder test harness ready')).toBeInTheDocument();
  });
});
