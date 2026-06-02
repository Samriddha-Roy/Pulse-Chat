import React from 'react';
import { useToastStore } from '../../store/useToastStore.js';
import { CheckCircle, Info, AlertTriangle, XCircle, PhoneCall, X } from 'lucide-react';

const ToastContainer = () => {
  const { toasts, removeToast } = useToastStore();

  if (toasts.length === 0) return null;

  const iconMap = {
    success: <CheckCircle className="w-5 h-5 text-emerald-400" />,
    info: <Info className="w-5 h-5 text-sky-400" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-400" />,
    error: <XCircle className="w-5 h-5 text-rose-400" />,
    call: <PhoneCall className="w-5 h-5 text-emerald-400 animate-bounce" />,
  };

  const borderClasses = {
    success: 'border-emerald-500/30 bg-emerald-950/20 shadow-emerald-500/5',
    info: 'border-sky-500/30 bg-sky-950/20 shadow-sky-500/5',
    warning: 'border-amber-500/30 bg-amber-950/20 shadow-amber-500/5',
    error: 'border-rose-500/30 bg-rose-950/20 shadow-rose-500/5',
    call: 'border-emerald-500/50 bg-slate-900/60 shadow-emerald-500/10 border-2',
  };

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`flex items-start gap-3.5 p-4 rounded-2xl border backdrop-blur-md shadow-lg pointer-events-auto transform transition-all duration-300 translate-y-0 animate-msg ${
            borderClasses[toast.type] || borderClasses.info
          }`}
        >
          <div className="shrink-0 mt-0.5">
            {iconMap[toast.type] || iconMap.info}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-100 leading-tight">
              {toast.message}
            </p>
          </div>

          <button
            onClick={() => removeToast(toast.id)}
            className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/5 transition-all duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
