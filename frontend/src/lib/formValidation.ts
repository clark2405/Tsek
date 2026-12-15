import { useEffect } from 'react';

type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function spokenText(node: HTMLElement): string {
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy
    .querySelectorAll('[role="img"][aria-label]')
    .forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
  return (copy.textContent || '').replace(/\s+/g, ' ').trim();
}

function linkError(el: FormControl, shown: boolean): void {
  const errorId = el.dataset.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
}

function isControl(el: EventTarget | null): el is FormControl {
  return (
    el instanceof HTMLElement &&
    el.matches('input, select, textarea')
  );
}

/**
 * Implements Modern Web Guidance "validate-input-after-interaction":
 * - Keeps aria-invalid="false" until user interaction / failed submit
 * - Supports :user-invalid with fallback classes for older engines
 * - Links data-error into aria-describedby only while invalid
 * - Announces blur errors via one polite visually-hidden live region
 */
export function useFormValidation(formRef: React.RefObject<HTMLFormElement | null>): void {
  useEffect(() => {
    const form = formRef.current;
    if (!form || typeof document === 'undefined') return;

    const supportsUserInvalid =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('selector(:user-invalid)');

    const dirty = new WeakMap<FormControl, { interacted: boolean; blurred: boolean }>();
    const flagged = new WeakSet<FormControl>();
    const announced = new WeakSet<FormControl>();

    const announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'visually-hidden';
    document.body.append(announcer);

    let announceTimer: number | undefined;
    let announcedField: FormControl | null = null;

    const announceError = (el: FormControl) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const errorEl = document.getElementById(errorId);
      if (!errorEl) return;
      const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
      window.clearTimeout(announceTimer);
      announcer.textContent = '';
      announcedField = el;
      announceTimer = window.setTimeout(() => {
        announcer.textContent = label + spokenText(errorEl);
      }, 500);
    };

    const syncAria = (el: FormControl, shouldAnnounce = false, forceInvalid?: boolean) => {
      let invalid = false;
      if (forceInvalid !== undefined) {
        invalid = forceInvalid;
      } else if (supportsUserInvalid) {
        try {
          invalid = el.matches(':user-invalid');
        } catch {
          invalid = !el.validity.valid;
        }
      } else {
        invalid = el.classList.contains('user-invalid-fallback');
      }

      if (invalid) {
        if (shouldAnnounce && !announced.has(el)) {
          announceError(el);
          announced.add(el);
        }
        el.setAttribute('aria-invalid', 'true');
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
        el.setAttribute('aria-invalid', 'false');
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          window.clearTimeout(announceTimer);
          announcer.textContent = '';
        }
      }
    };

    form.querySelectorAll<FormControl>('input, select, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) {
        el.setAttribute('aria-invalid', 'false');
      }
    });

    const onBlur = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      if (!supportsUserInvalid) {
        const st = dirty.get(el) || { interacted: false, blurred: false };
        st.blurred = true;
        dirty.set(el, st);
        if (st.interacted) {
          const invalid = !el.validity.valid;
          el.classList.toggle('user-invalid-fallback', invalid);
          el.classList.toggle('user-valid-fallback', !invalid);
          syncAria(el, true, invalid);
        }
      } else {
        syncAria(el, true);
      }
    };

    const onInput = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      if (!supportsUserInvalid) {
        const st = dirty.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirty.set(el, st);
        if (st.blurred) {
          const invalid = !el.validity.valid;
          el.classList.toggle('user-invalid-fallback', invalid);
          el.classList.toggle('user-valid-fallback', !invalid);
          syncAria(el, false, invalid);
        }
      } else if (el.hasAttribute('aria-invalid')) {
        syncAria(el, false);
      }
    };

    const onChange = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      if (!supportsUserInvalid) {
        const st = dirty.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirty.set(el, st);
        if (st.blurred) {
          const invalid = !el.validity.valid;
          el.classList.toggle('user-invalid-fallback', invalid);
          el.classList.toggle('user-valid-fallback', !invalid);
          syncAria(el, true, invalid);
        }
      } else {
        syncAria(el, true);
      }
    };

    const onInvalid = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      announced.add(el);
      if (!supportsUserInvalid) {
        dirty.set(el, { interacted: true, blurred: true });
        el.classList.add('user-invalid-fallback');
        el.classList.remove('user-valid-fallback');
        syncAria(el, false, true);
      } else {
        syncAria(el, false);
      }
    };

    const onReset = () => {
      window.setTimeout(() => {
        form.querySelectorAll<FormControl>('input, select, textarea').forEach((el) => {
          dirty.delete(el);
          el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
          syncAria(el, false, false);
        });
      });
    };

    form.addEventListener('blur', onBlur, true);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onChange, true);
    form.addEventListener('invalid', onInvalid, true);
    form.addEventListener('reset', onReset, true);

    return () => {
      window.clearTimeout(announceTimer);
      form.removeEventListener('blur', onBlur, true);
      form.removeEventListener('input', onInput);
      form.removeEventListener('change', onChange, true);
      form.removeEventListener('invalid', onInvalid, true);
      form.removeEventListener('reset', onReset, true);
      announcer.remove();
    };
  }, [formRef]);
}
