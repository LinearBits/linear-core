/**
 * @vitest-environment happy-dom
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Pager } from './Pager';

afterEach(cleanup);

describe('Pager', () => {
  it('passes data attributes through to the navigation', () => {
    const { getByRole } = render(
      <Pager page={0} pageCount={3} onPageChange={() => undefined} data-print="hide" />,
    );
    expect(getByRole('navigation', { name: 'Pages' }).getAttribute('data-print')).toBe('hide');
  });
});
