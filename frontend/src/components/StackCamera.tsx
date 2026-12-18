// Stack mode: the camera stays open over the Check tab and takes each Tsek
// sheet by itself once its 4 corners are found and the page is still. The
// teacher puts one paper down after another; each photo joins the queue.
//
// Frames are looked at on this device and never leave it. Only the photos
// taken go to the queue, the same as photos chosen by hand.

import { useEffect, useRef, useState } from 'react';
import { findSheet } from '../core/omr';
import type { Exam } from '../core/types';
import { STACK_HINTS, STACK_START, stackStep, stackTaken, type StackHint } from '../lib/stackMode';
import type { Pt } from '../core/sheetLayout';
import { Button } from './Button';
import { Icon } from './Icon';

/** Long side of the frame we look for corners in. Small, so it's quick. */
const LOOK_SIZE = 720;
/** Pause between looks (ms). */
const LOOK_EVERY = 250;

export function StackCamera({
  exam,
  onPhoto,
  onClose,
  onNoCamera,
}: {
  exam: Pick<Exam, 'id' | 'items'>;
  onPhoto: (file: File) => void;
  onClose: () => void;
  /** The camera can't open here: use the phone's own camera instead. */
  onNoCamera: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const takeRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState<StackHint>('show');
  const [corners, setCorners] = useState<{ pts: Pt[]; w: number; h: number; ok: boolean } | null>(
    null
  );
  const [count, setCount] = useState(0);
  const [flash, setFlash] = useState(0);

  // Latest callbacks, so the camera loop doesn't restart when they change.
  const onPhotoRef = useRef(onPhoto);
  const onNoCameraRef = useRef(onNoCamera);
  onPhotoRef.current = onPhoto;
  onNoCameraRef.current = onNoCamera;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let state = STACK_START;
    const look = document.createElement('canvas');
    const lookCtx = look.getContext('2d', { willReadFrequently: true });

    const take = () => {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d')?.drawImage(v, 0, 0);
      c.toBlob(
        (blob) => {
          if (!blob || stopped) return;
          const file = new File([blob], `stack-${Date.now()}.jpg`, { type: 'image/jpeg' });
          onPhotoRef.current(file);
        },
        'image/jpeg',
        0.92
      );
      setCount((n) => n + 1);
      setFlash((n) => n + 1);
      navigator.vibrate?.(30);
    };
    takeRef.current = () => {
      take();
      state = stackTaken(performance.now());
      setHint('next');
    };

    const tick = () => {
      if (stopped) return;
      const v = videoRef.current;
      if (v && v.videoWidth && lookCtx) {
        const k = Math.min(1, LOOK_SIZE / Math.max(v.videoWidth, v.videoHeight));
        const w = Math.round(v.videoWidth * k);
        const h = Math.round(v.videoHeight * k);
        if (look.width !== w || look.height !== h) {
          look.width = w;
          look.height = h;
        }
        lookCtx.drawImage(v, 0, 0, w, h);
        const found = findSheet(lookCtx.getImageData(0, 0, w, h), exam);
        const r = stackStep(state, found, performance.now());
        state = r.state;
        setHint(r.hint);
        setCorners(found ? { pts: found.corners, w, h, ok: found.sameExam } : null);
        if (r.capture) take();
      }
      timer = window.setTimeout(tick, LOOK_EVERY);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('No camera');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (stopped) return;
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play().catch(() => {});
        setReady(true);
        tick();
      } catch {
        if (!stopped) onNoCameraRef.current();
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [exam]);

  useEffect(() => {
    doneRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="stackCam" role="dialog" aria-modal="true" aria-label="Stack mode camera">
      <video ref={videoRef} className="stackVideo" playsInline muted aria-hidden="true" />
      {corners && (
        <svg
          className="stackCorners"
          viewBox={`0 0 ${corners.w} ${corners.h}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <polygon
            className={corners.ok ? 'ok' : 'other'}
            points={corners.pts.map((p) => `${p.x},${p.y}`).join(' ')}
          />
          {corners.pts.map((p, i) => (
            <circle key={i} className={corners.ok ? 'ok' : 'other'} cx={p.x} cy={p.y} r={10} />
          ))}
        </svg>
      )}
      {flash > 0 && <div key={flash} className="stackFlash" aria-hidden="true" />}

      <div className="stackTop">
        <span className="stackCount" aria-live="polite">
          {count === 1 ? '1 paper' : `${count} papers`}
        </span>
        <Button ref={doneRef} variant="pill" onClick={onClose}>
          <Icon name="check" size={18} />
          Done
        </Button>
      </div>

      <div className="stackBottom">
        <p className={`stackHint${hint === 'other' ? ' warn' : ''}`} role="status">
          {ready ? STACK_HINTS[hint] : 'Opening the camera…'}
        </p>
        <button
          type="button"
          className="stackShutter press"
          aria-label="Take it now"
          disabled={!ready}
          onClick={() => takeRef.current()}
        >
          <span />
        </button>
        <p className="stackNote">
          Lay each paper flat. Tsek takes it when the corners light up and it’s still.
        </p>
      </div>
    </div>
  );
}
