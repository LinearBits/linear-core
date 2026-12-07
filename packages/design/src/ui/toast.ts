import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'good' | 'bad' | 'warn' | 'success' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number;
  action?: ToastAction | undefined;
}

export interface ToastApi {
  push: (message: string, tone?: ToastTone, action?: ToastAction) => void;
}

/**
 * The host's toast stack. A host shell (Learn's ToastProvider) provides it;
 * apps and SDK packs read it through `useToast` without importing the shell.
 */
export const ToastContext = createContext<ToastApi | null>(null);

const NO_PROVIDER_API: ToastApi = { push: () => {} };

export function useToast(): ToastApi {
  return useContext(ToastContext) ?? NO_PROVIDER_API;
}
