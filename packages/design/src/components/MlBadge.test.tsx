/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ML_BADGE_TITLE, MlBadge } from './MlBadge';

describe('MlBadge', () => {
  it('shows the letters ML and names itself for assistive tech', () => {
    render(<MlBadge />);
    const badge = screen.getByRole('img', { name: 'Machine learning' });
    expect(badge.textContent).toBe('ML');
    expect(badge.getAttribute('title')).toBe(ML_BADGE_TITLE);
    expect(badge.hasAttribute('data-ml-badge')).toBe(true);
  });

  it('takes a model-specific hover text and host classes', () => {
    render(<MlBadge title="Solve time from a model" className="mt-px" />);
    const badge = screen.getByRole('img', { name: 'Machine learning' });
    expect(badge.getAttribute('title')).toBe('Solve time from a model');
    expect(badge.className).toContain('ml-badge');
    expect(badge.className).toContain('mt-px');
  });
});
