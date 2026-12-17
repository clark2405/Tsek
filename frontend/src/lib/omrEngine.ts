// Which reader checks a sheet photo: the Rust core (WebAssembly, in a worker)
// or the TypeScript core (core/omr.ts, on the main thread).
//
// The Rust core is used when the browser can run it and the build includes it
// (npm run build:wasm). If it can't start, or fails on a photo, Tsek uses the
// TypeScript reader instead, so checking never stops.
//
// For testing on a phone, add ?engine=… to the address once (it is
// remembered on that device), or set localStorage 'tsek.engine':
//   rust     the default
//   ts       the TypeScript reader only
//   compare  read with both, log any difference and both timings

import type { RgbaImage } from '../core/omr';
import type { Exam } from '../core/types';
import type { WasmRead } from '../core/wasm';

export type EngineMode = 'rust' | 'ts' | 'compare';

type Ask =
  | { type: 'init'; url: string }
  | {
      type: 'scan';
      exam: Pick<Exam, 'id' | 'items'>;
      width: number;
      height: number;
      data: ArrayBuffer;
    };

export type WorkerRequest = Ask & { id: number };

export type WorkerReply =
  | { id: number; type: 'ready'; version: string }
  | {
      id: number;
      type: 'scan';
      res: WasmRead;
      crops: { name: RgbaImage; items: Array<[number, RgbaImage]> } | null;
      readMs: number;
    }
  | { id: number; type: 'error'; message: string };

export type WorkerScan = Extract<WorkerReply, { type: 'scan' }>;

// The module the build made from ../core, if it made one.
const built = import.meta.glob<string>('../wasm/tsek_core.wasm', {
  query: '?url',
  import: 'default',
  eager: true,
});
const WASM_URL: string | undefined = Object.values(built)[0];

const KEY = 'tsek.engine';

export function engineMode(): EngineMode {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('engine');
    if (fromUrl === 'rust' || fromUrl === 'ts' || fromUrl === 'compare') {
      localStorage.setItem(KEY, fromUrl);
      return fromUrl;
    }
    const saved = localStorage.getItem(KEY);
    if (saved === 'ts' || saved === 'compare') return saved;
  } catch {
    // No storage (private mode, or not a browser): use the default.
  }
  return 'rust';
}

export class RustReader {
  private worker: Worker;
  private next = 1;
  private waiting = new Map<number, (r: WorkerReply) => void>();
  version = '';

  constructor(worker: Worker) {
    this.worker = worker;
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      const done = this.waiting.get(e.data.id);
      this.waiting.delete(e.data.id);
      done?.(e.data);
    };
    worker.onerror = () => {
      // A crashed worker answers nobody: fail everything still waiting.
      for (const [id, done] of this.waiting) done({ id, type: 'error', message: 'The reader stopped' });
      this.waiting.clear();
    };
  }

  private ask(msg: Ask, transfer: Transferable[] = []): Promise<WorkerReply> {
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  terminate() {
    this.worker.terminate();
  }

  async init(url: string) {
    const r = await this.ask({ type: 'init', url });
    if (r.type !== 'ready') throw new Error(r.type === 'error' ? r.message : 'The reader didn’t start');
    this.version = r.version;
  }

  /** Reads the photo. Its pixels move to the worker: `img` can't be used after this. */
  async scan(img: RgbaImage, exam: Pick<Exam, 'id' | 'items'>): Promise<WorkerScan> {
    const data = img.data.buffer as ArrayBuffer;
    const r = await this.ask(
      { type: 'scan', exam: { id: exam.id, items: exam.items }, width: img.width, height: img.height, data },
      [data]
    );
    if (r.type !== 'scan') throw new Error(r.type === 'error' ? r.message : 'Unexpected reply');
    return r;
  }
}

let starting: Promise<RustReader | null> | null = null;
let current: RustReader | null = null;

/** The Rust reader, started once. Null when this browser or build can't run it. */
export function rustReader(): Promise<RustReader | null> {
  if (!starting) {
    starting = (async () => {
      if (!WASM_URL || typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return null;
      let worker: Worker | null = null;
      try {
        worker = new Worker(new URL('./omrWorker.ts', import.meta.url), { type: 'module' });
        const reader = new RustReader(worker);
        await reader.init(new URL(WASM_URL, window.location.href).href);
        current = reader;
        return reader;
      } catch (err) {
        console.warn('Tsek: the Rust reader couldn’t start; using the TypeScript reader.', err);
        worker?.terminate();
        return null;
      }
    })();
  }
  return starting;
}

/** Forget a reader that failed, so the next photo starts a fresh one. */
export function dropRustReader() {
  current?.terminate();
  current = null;
  starting = null;
}
