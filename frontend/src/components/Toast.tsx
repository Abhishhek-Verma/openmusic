import type { ToastItem } from '../types';
import { IconAlert, IconCheck, IconX } from './Icons';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (!toasts.length) return null;
  return (
    <div class="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} class={`toast toast-${toast.type}`}>
          <span class="toast-icon">
            {toast.type === 'success' ? (
              <IconCheck size={16} />
            ) : toast.type === 'error' ? (
              <IconAlert size={16} />
            ) : null}
          </span>
          <span class="toast-msg">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              class="toast-action"
              onClick={() => {
                toast.onAction?.();
                onDismiss(toast.id);
              }}
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            class="toast-close"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            <IconX size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
