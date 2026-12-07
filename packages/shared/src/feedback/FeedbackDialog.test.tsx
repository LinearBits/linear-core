/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FeedbackDialog } from './FeedbackDialog';
import { capturePageContext } from './pageContext';

const api = vi.hoisted(() => {
  const resolvers: Array<(value: unknown) => void> = [];
  return {
    resolvers,
    submitFeedback: vi.fn(() => new Promise((resolve) => resolvers.push(resolve))),
  };
});

vi.mock('./feedbackApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./feedbackApi')>()),
  submitFeedback: api.submitFeedback,
}));

vi.mock('./screenshot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./screenshot')>()),
  screenshotCaptureSupported: () => false,
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  api.submitFeedback.mockClear();
  api.resolvers.length = 0;
});

const context = capturePageContext({ app: 'pad', route: 'workspace' });
const sent = (reference: string) => ({
  ok: true,
  status: 201,
  data: { id: reference, reference, status: 'new' },
});

it('a report closed and reopened mid-send is sent once and its outcome shown', async () => {
  const view = (open: boolean) => (
    <FeedbackDialog open={open} onClose={() => {}} context={context} />
  );
  const { rerender } = render(view(true));
  fireEvent.change(screen.getByLabelText(/Details/), {
    target: { value: 'The run button hangs.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  expect(api.submitFeedback).toHaveBeenCalledTimes(1);

  rerender(view(false));
  rerender(view(true));
  expect(screen.getByDisplayValue('The run button hangs.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Send/ }));
  expect(api.submitFeedback).toHaveBeenCalledTimes(1);

  await act(async () => api.resolvers[0]!(sent('FB-1')));
  expect(await screen.findByText('FB-1')).toBeTruthy();
});

it('another account opening the dialog mid-send starts clean', async () => {
  const view = (open: boolean, accountEmail: string) => (
    <FeedbackDialog open={open} onClose={() => {}} context={context} accountEmail={accountEmail} />
  );
  const { rerender } = render(view(true, 'a@example.com'));
  fireEvent.change(screen.getByLabelText(/Details/), { target: { value: 'From account A.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  rerender(view(false, 'a@example.com'));
  rerender(view(true, 'b@example.com'));
  fireEvent.change(screen.getByLabelText(/Details/), { target: { value: 'From account B.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  expect(api.submitFeedback).toHaveBeenCalledTimes(2);

  await act(async () => api.resolvers[0]!(sent('FB-A')));
  expect(screen.queryByText('FB-A')).toBeNull();
  await act(async () => api.resolvers[1]!(sent('FB-B')));
  expect(await screen.findByText('FB-B')).toBeTruthy();
});
