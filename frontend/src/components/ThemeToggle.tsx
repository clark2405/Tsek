import { useEffect } from 'react';
import { Icon } from './Icon';

const STORAGE_KEY = 'color-scheme';

function ensureColorSchemeMeta(): HTMLMetaElement | null {
  if (typeof document === 'undefined') return null;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    meta.content = 'light dark';
    document.head.appendChild(meta);
  }
  return meta;
}

function getSystemScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredScheme(): 'light' | 'dark' | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyScheme(value: 'light' | 'dark' | null): void {
  const meta = ensureColorSchemeMeta();
  if (meta) {
    meta.content = value ?? 'light dark';
  }
  if (typeof document !== 'undefined') {
    if (value) {
      document.documentElement.dataset.theme = value;
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }
}

export function ThemeToggle() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    applyScheme(readStoredScheme());

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        applyScheme(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleToggle = () => {
    const systemScheme = getSystemScheme();
    const stored = readStoredScheme();
    const currentRendered = stored ?? systemScheme;
    const target: 'light' | 'dark' = currentRendered === 'dark' ? 'light' : 'dark';

    if (target === systemScheme) {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      applyScheme(null);
    } else {
      try {
        window.localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // Ignore storage errors
      }
      applyScheme(target);
    }
  };

  return (
    <button
      type="button"
      className="themeToggle press"
      title="Switch light or dark theme"
      onClick={handleToggle}
    >
      <span className="themeShowInLight">
        <Icon name="moon" size={18} strokeWidth={2.2} />
        <span className="visually-hidden">Switch to dark theme</span>
      </span>
      <span className="themeShowInDark">
        <Icon name="sun" size={18} strokeWidth={2.2} />
        <span className="visually-hidden">Switch to light theme</span>
      </span>
    </button>
  );
}
