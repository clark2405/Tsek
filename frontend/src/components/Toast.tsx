import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface ToastContextValue {
  showToast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string) => {
    setMessage(text);
    setVisible(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setVisible(false), 2800);
  }, []);

  useEffect(() => {
    return () => window.clearTimeout(timerRef.current);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className={`toast${visible ? ' show' : ''}`} role="status" aria-live="polite">
        {message}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export function triggerConfetti(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  // Highlighter, red pen, blue rule and ink: the colours on a checked paper.
  const colors = ['#E4FF3C', '#E0301E', '#8FA6E0', '#12142B'];
  for (let k = 0; k < 40; k++) {
    const el = document.createElement('i');
    el.className = 'cf';
    el.style.cssText = `left:50%;top:38%;background:${colors[k % 4]};--dx:${(Math.random() - 0.5) * 560}px;--dy:${180 + Math.random() * 340}px;--r:${Math.random() * 720}deg`;
    document.body.append(el);
    window.setTimeout(() => el.remove(), 1300);
  }
}
