/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Btn, Button, Field, Hint, TextInput } from './formControls';

afterEach(cleanup);

describe('Button loading', () => {
  it('keeps the busy button enabled and focusable but marks it disabled and busy', () => {
    const { getByRole, rerender } = render(<Button>Save</Button>);
    const button = getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    button.focus();
    rerender(<Button loading>Save</Button>);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(button);
  });

  it('swallows clicks while loading and runs them again once settled', () => {
    const onClick = vi.fn();
    const onParentClick = vi.fn();
    const { getByRole, rerender } = render(
      <div onClick={onParentClick}>
        <Button loading onClick={onClick}>
          Save
        </Button>
      </div>,
    );
    fireEvent.click(getByRole('button', { name: 'Save' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
    rerender(
      <div onClick={onParentClick}>
        <Button onClick={onClick}>Save</Button>
      </div>,
    );
    fireEvent.click(getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(getByRole('button', { name: 'Save' }).hasAttribute('aria-disabled')).toBe(false);
  });

  it('blocks the form submission a click on a busy submit button would start', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const { getByRole, rerender } = render(
      <form onSubmit={onSubmit}>
        <input aria-label="Name" />
        <Btn type="submit" loading>
          Save
        </Btn>
      </form>,
    );
    fireEvent.click(getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    rerender(
      <form onSubmit={onSubmit}>
        <input aria-label="Name" />
        <Btn type="submit">Save</Btn>
      </form>,
    );
    fireEvent.click(getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('stays natively disabled when the caller disables it', () => {
    const { getByRole } = render(
      <Button loading disabled>
        Save
      </Button>,
    );
    const button = getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('aria-disabled')).toBe(false);
  });

  it('shows the spinner in place of the Btn icon', () => {
    const { getByRole } = render(
      <Btn loading icon={<svg data-testid="icon" />}>
        Save
      </Btn>,
    );
    const button = getByRole('button', { name: 'Save' });
    expect(button.querySelector('[data-testid="icon"]')).toBeNull();
    expect(button.querySelector('svg.animate-spin')).not.toBeNull();
  });
});

describe('Btn', () => {
  it('forwards ref to the button', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Btn ref={ref}>Copy</Btn>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    expect(ref.current?.textContent).toBe('Copy');
  });

  it('is a forwardRef component, so a ref reaches it under React 18 too', () => {
    const forwardRefType = Symbol.for('react.forward_ref');
    expect((Btn as unknown as { $$typeof: symbol }).$$typeof).toBe(forwardRefType);
    expect((TextInput as unknown as { $$typeof: symbol }).$$typeof).toBe(forwardRefType);
  });

  it('takes a possibly-undefined loading', () => {
    const loading: boolean | undefined = undefined;
    const { getByRole } = render(<Btn loading={loading}>Save</Btn>);
    expect(getByRole('button', { name: 'Save' }).hasAttribute('aria-busy')).toBe(false);
  });

  it('gives extra-small and icon-only buttons the larger hit area', () => {
    const { getByRole } = render(
      <>
        <Btn size="xs">Pay</Btn>
        <Btn aria-label="One more" icon={<svg />} />
        <Btn icon={<svg />}>Add line</Btn>
      </>,
    );
    expect(getByRole('button', { name: 'Pay' }).className).toContain('shared-btn--hit');
    expect(getByRole('button', { name: 'One more' }).className).toContain('shared-btn--hit');
    expect(getByRole('button', { name: 'Add line' }).className).not.toContain('shared-btn--hit');
  });

  it('lets a caller position the button without losing the hit area', () => {
    const { getByRole } = render(
      <Btn size="xs" className="absolute end-2 top-2">
        Close
      </Btn>,
    );
    const classes = getByRole('button', { name: 'Close' }).className.split(' ');
    expect(classes).toContain('absolute');
    expect(classes).not.toContain('relative');
    expect(classes.some((name) => name.startsWith('after:inset-y-'))).toBe(true);
  });
});

describe('TextInput', () => {
  it('forwards ref to the input', () => {
    const ref = createRef<HTMLInputElement>();
    render(<TextInput ref={ref} aria-label="Question" />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });
});

describe('Field', () => {
  it('accepts an undefined hint and className', () => {
    const hint: string | undefined = undefined;
    const className: string | undefined = undefined;
    const { getByRole } = render(
      <Field label="Amount" hint={hint} className={className}>
        <TextInput />
      </Field>,
    );
    expect(getByRole('textbox', { name: 'Amount' }).hasAttribute('aria-describedby')).toBe(false);
  });

  it('accepts undefined for every optional prop', () => {
    const missing: undefined = undefined;
    const { getByRole, getByText } = render(
      <>
        <Field label={missing} required={missing} dense={missing} hint="Shown">
          <TextInput aria-label="Amount" />
        </Field>
        <Hint id={missing} className={missing}>
          Plain hint
        </Hint>
      </>,
    );
    expect(getByRole('textbox', { name: 'Amount' }).hasAttribute('aria-required')).toBe(false);
    expect(getByText('Plain hint').hasAttribute('id')).toBe(false);
  });
});
