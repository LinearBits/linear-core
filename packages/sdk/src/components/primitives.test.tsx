/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Callout, Card, Tabs, tabPanelProps, type TabItem } from './primitives';

afterEach(cleanup);

describe('Card', () => {
  it('titles with an h3 by default and takes a heading level', () => {
    const { getByRole, rerender } = render(<Card title="Workbench" />);
    expect(getByRole('heading', { name: 'Workbench' }).tagName).toBe('H3');
    rerender(<Card title="Workbench" headingLevel={1} />);
    expect(getByRole('heading', { name: 'Workbench', level: 1 })).toBeTruthy();
  });
});

describe('Callout', () => {
  it('passes role and aria attributes through', () => {
    const { getByRole } = render(
      <Callout tone="bad" role="alert" aria-live="assertive" aria-labelledby="t">
        Could not load the journal.
      </Callout>,
    );
    const alert = getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(alert.getAttribute('aria-labelledby')).toBe('t');
  });
});

type View = 'notes' | 'tests' | 'runs';
const ITEMS: readonly TabItem<View>[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'tests', label: 'Tests' },
  { id: 'runs', label: 'Runs' },
];

function Bar({ idPrefix, dir }: { readonly idPrefix?: string; readonly dir?: 'rtl' }) {
  const [value, setValue] = useState<View>('notes');
  return (
    <div dir={dir} style={dir ? { direction: 'rtl' } : undefined}>
      <Tabs
        items={ITEMS}
        value={value}
        onChange={setValue}
        aria-label="Workbench views"
        {...(idPrefix ? { idPrefix } : {})}
      />
      {idPrefix && <div {...tabPanelProps(idPrefix, value)}>{value} panel</div>}
    </div>
  );
}

describe('Tabs', () => {
  it('ties each tab to its panel through idPrefix', () => {
    const { getByRole } = render(<Bar idPrefix="wb" />);
    const tab = getByRole('tab', { name: 'Notes' });
    expect(tab.id).toBe('wb-tab-notes');
    expect(tab.getAttribute('aria-controls')).toBe('wb-panel-notes');
    const panel = getByRole('tabpanel', { name: 'Notes' });
    expect(panel.id).toBe('wb-panel-notes');
    expect(getByRole('tablist', { name: 'Workbench views' })).toBeTruthy();
  });

  it('renders no ids without idPrefix', () => {
    const { getByRole } = render(<Bar />);
    expect(getByRole('tab', { name: 'Notes' }).hasAttribute('id')).toBe(false);
    expect(getByRole('tab', { name: 'Notes' }).hasAttribute('aria-controls')).toBe(false);
  });

  it('keeps one tab stop and moves with arrows, Home, and End', () => {
    const { getByRole } = render(<Bar />);
    const notes = getByRole('tab', { name: 'Notes' });
    expect(notes.tabIndex).toBe(0);
    expect(getByRole('tab', { name: 'Tests' }).tabIndex).toBe(-1);
    notes.focus();
    fireEvent.keyDown(notes, { key: 'ArrowRight' });
    const tests = getByRole('tab', { name: 'Tests' });
    expect(document.activeElement).toBe(tests);
    expect(tests.getAttribute('aria-selected')).toBe('true');
    expect(tests.tabIndex).toBe(0);
    fireEvent.keyDown(tests, { key: 'End' });
    expect(document.activeElement).toBe(getByRole('tab', { name: 'Runs' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByRole('tab', { name: 'Notes' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(getByRole('tab', { name: 'Runs' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(getByRole('tab', { name: 'Notes' }).getAttribute('aria-selected')).toBe('true');
  });

  it('mirrors the arrows right to left', () => {
    const { getByRole } = render(<Bar dir="rtl" />);
    const notes = getByRole('tab', { name: 'Notes' });
    notes.focus();
    fireEvent.keyDown(notes, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(getByRole('tab', { name: 'Tests' }));
  });
});
