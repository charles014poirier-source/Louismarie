'use client';

// Notifications de réussite et d'erreur, annoncées aux lecteurs d'écran et visibles assez
// longtemps pour être lues. Un message d'erreur reste plus longtemps qu'une confirmation.

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export type ToastTone = 'success' | 'error';
interface Toast {
  id: number;
  tone: ToastTone;
  text: string;
}

interface ToastApi {
  notify: (tone: ToastTone, text: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const LIFETIME: Record<ToastTone, number> = { success: 6000, error: 9000 };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  const notify = useCallback(
    (tone: ToastTone, text: string) => {
      const id = next.current++;
      setToasts((current) => [...current.slice(-3), { id, tone, text }]);
      window.setTimeout(() => dismiss(id), LIFETIME[tone]);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 px-4 pb-4 sm:items-end sm:px-6 sm:pb-6">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
              toast.tone === 'error' ? 'border-red-300 bg-red-50 text-red-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
          >
            <p className="flex-1 leading-5">{toast.text}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="min-h-9 min-w-9 shrink-0 rounded-md px-2 font-medium underline decoration-from-font underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            >
              Fermer
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToasts(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('ToastProvider est absent.');
  return api;
}
