/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from 'vitest';
import { listFocusables, tabWrapTarget } from './focusable';

afterEach(() => {
  document.body.innerHTML = '';
});

function panel(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

describe('listFocusables', () => {
  it('skips stops Tab never reaches, so a trap wraps from the real first and last', () => {
    const root = panel(`
      <div role="tablist">
        <button id="tab-a" role="tab" tabindex="-1">A</button>
        <button id="tab-b" role="tab" tabindex="0">B</button>
      </div>
      <input id="field" />
      <div role="toolbar">
        <button id="tool-a" tabindex="0">Bold</button>
        <button id="tool-b" tabindex="-1">Italic</button>
      </div>
    `);

    expect(listFocusables(root).map((el) => el.id)).toEqual(['tab-b', 'field', 'tool-a']);
  });

  it('keeps a contenteditable field without a tabindex attribute', () => {
    const root = panel('<div id="note" contenteditable="true"></div><button id="ok">OK</button>');

    expect(listFocusables(root).map((el) => el.id)).toEqual(['note', 'ok']);
  });
});

describe('tabWrapTarget', () => {
  it('wraps from focus that rests outside the tab order once no stop lies ahead', () => {
    const root = panel(`
      <button id="close">Close</button>
      <input id="field" />
      <div role="menu"><button id="item" role="menuitem" tabindex="-1">Item</button></div>
    `);
    const stops = listFocusables(root);
    const byId = (id: string) => root.querySelector<HTMLElement>(`#${id}`);

    expect(tabWrapTarget(stops, byId('item'), false)?.id).toBe('close');
    expect(tabWrapTarget(stops, byId('field'), false)?.id).toBe('close');
    expect(tabWrapTarget(stops, byId('close'), false)).toBeNull();
    expect(tabWrapTarget(stops, byId('field'), true)).toBeNull();
    expect(tabWrapTarget(stops, byId('close'), true)?.id).toBe('field');
    expect(tabWrapTarget(stops, root, true)?.id).toBe('field');
    expect(tabWrapTarget(stops, root, false)).toBeNull();
    expect(tabWrapTarget(stops, null, false)?.id).toBe('close');
    expect(tabWrapTarget([], byId('item'), false)).toBeNull();
  });
});
