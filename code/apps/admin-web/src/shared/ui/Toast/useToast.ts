import { type ToastInput, toastBus } from './toast-bus';

/** Returns `show(toast)`. One toast is visible at a time; a new one replaces the old. */
export function useToast(): (toast: ToastInput) => void {
  return toastBus.show;
}
