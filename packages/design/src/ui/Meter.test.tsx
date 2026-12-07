/**
 * @vitest-environment happy-dom
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Meter } from './Meter';

afterEach(cleanup);

describe('Meter', () => {
  it('draws a block bar by default', () => {
    const { getByRole } = render(<Meter value={0.5} label="Done" />);
    const bar = getByRole('progressbar', { name: 'Done' });
    expect(bar.tagName).toBe('DIV');
    expect(bar.firstElementChild?.tagName).toBe('DIV');
  });

  it('draws inline elements with as="span", so it can sit in a button', () => {
    const { getByRole } = render(
      <button type="button">
        Ana <Meter as="span" value={3} max={4} label="Onboarding" />
      </button>,
    );
    const bar = getByRole('progressbar', { name: 'Onboarding' });
    expect(bar.tagName).toBe('SPAN');
    expect(bar.className).toContain('block');
    expect(bar.firstElementChild?.tagName).toBe('SPAN');
    expect(bar.getAttribute('aria-valuetext')).toBe('75%');
    expect(bar.querySelector('div')).toBeNull();
  });
});
