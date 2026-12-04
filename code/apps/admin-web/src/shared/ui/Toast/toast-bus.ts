/** Toast meanings and their icons (03 C.18.1). */
export type ToastTone = 'success' | 'info' | 'alert' | 'lock' | 'error';

export interface ToastInput {
  text: string;
  /** Default success. `error` stays 6 s and is announced as an alert. */
  tone?: ToastTone;
  /** A second, smaller line, e.g. "Ref 0b9f6c1e". */
  detail?: string;
}

type Listener = (toast: ToastInput) => void;
const listeners = new Set<Listener>();

/** Lets code outside React (the query client) raise a toast; ToastProvider shows it. */
export const toastBus = {
  show: (toast: ToastInput): void => {
    for (const listener of listeners) listener(toast);
  },
  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
