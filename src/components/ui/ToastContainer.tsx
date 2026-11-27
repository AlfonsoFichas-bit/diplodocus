import type { ToastItem, ToastType } from "../../types/studio";

const TOAST_COLORS: Record<ToastType, string> = {
  info: "bg-studio-card border-indigo-500/50 text-slate-100",
  success: "bg-emerald-950/90 border-emerald-500/50 text-emerald-200",
  error: "bg-rose-950/90 border-rose-500/50 text-rose-200",
  warning: "bg-amber-950/90 border-amber-500/50 text-amber-200",
};

interface ToastContainerProps {
  toasts: ToastItem[];
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs font-medium backdrop-blur-md transition-all duration-300 max-w-sm ${TOAST_COLORS[toast.type]}`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
