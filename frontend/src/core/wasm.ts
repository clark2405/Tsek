// Loads the Rust checking core (core/ at the repo root, built to WebAssembly)
// and calls it.
//
// The module has one entry point, tsek_call: it takes a JSON request and,
// for photo work, the photo's RGBA pixels, and answers in JSON (plus pixels
// for warpRect). See core/src/ffi.rs.

import type { LayoutPage, MmRect } from './sheetLayout';
import type { Homography, OmrAnswer, OmrFailure, RgbaImage } from './omr';
import type { Exam } from './types';

/** The ops this file knows how to call. Matches API_VERSION in core/src/ffi.rs. */
export const WASM_API = 1;

interface Exports {
  memory: WebAssembly.Memory;
  tsek_alloc(len: number): number;
  tsek_free(ptr: number, len: number): void;
  tsek_call(req: number, reqLen: number, img: number, imgLen: number): number;
  tsek_out(): number;
  tsek_bin(): number;
  tsek_bin_len(): number;
}

/** A photo copied into the module's memory once, for several calls. */
export interface WasmPhoto {
  width: number;
  height: number;
  ptr: number;
  len: number;
}

export type WasmRead =
  | {
      ok: true;
      page: number;
      pageCount: number;
      layoutPage: LayoutPage;
      H: Homography;
      answers: OmrAnswer[];
    }
  | { ok: false; reason: OmrFailure };

const enc = new TextEncoder();
const dec = new TextDecoder();

export class TsekCore {
  private x: Exports;

  constructor(instance: WebAssembly.Instance) {
    this.x = instance.exports as unknown as Exports;
  }

  private bytes(ptr: number, len: number): Uint8Array {
    // Read memory.buffer each time: it is replaced when the module's memory grows.
    return new Uint8Array(this.x.memory.buffer, ptr, len);
  }

  /** Copy bytes in; give the room back with free(). */
  private put(data: Uint8Array): { ptr: number; len: number } {
    const len = data.length;
    const ptr = this.x.tsek_alloc(len);
    if (len) this.bytes(ptr, len).set(data);
    return { ptr, len };
  }

  private free(p: { ptr: number; len: number }) {
    this.x.tsek_free(p.ptr, p.len);
  }

  /** Run one op. Throws when the core reports an error. */
  call<T>(req: Record<string, unknown>, photo?: WasmPhoto): { json: T; bin: Uint8Array } {
    const body = this.put(enc.encode(JSON.stringify(req)));
    try {
      const n = this.x.tsek_call(body.ptr, body.len, photo?.ptr ?? 0, photo?.len ?? 0);
      const json = JSON.parse(dec.decode(this.bytes(this.x.tsek_out(), n)));
      if (json && typeof json === 'object' && 'error' in json) {
        throw new Error(`Tsek core: ${json.error}`);
      }
      const binLen = this.x.tsek_bin_len();
      const bin = binLen ? this.bytes(this.x.tsek_bin(), binLen).slice() : new Uint8Array(0);
      return { json: json as T, bin };
    } finally {
      this.free(body);
    }
  }

  loadPhoto(img: RgbaImage): WasmPhoto {
    const data = img.data instanceof Uint8Array ? img.data : new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    const p = this.put(data);
    return { width: img.width, height: img.height, ...p };
  }

  freePhoto(photo: WasmPhoto) {
    this.free(photo);
  }

  version(): { api: number; crate: string; analysis: boolean } {
    return this.call<{ api: number; crate: string; analysis: boolean }>({ op: 'version' }).json;
  }

  readSheet(photo: WasmPhoto, exam: Pick<Exam, 'id' | 'items'>): WasmRead {
    return this.call<WasmRead>(
      { op: 'readSheet', width: photo.width, height: photo.height, exam: { id: exam.id, items: exam.items } },
      photo
    ).json;
  }

  warpRect(photo: WasmPhoto, H: Homography, rect: MmRect, scale = 6): RgbaImage {
    const { json, bin } = this.call<{ width: number; height: number }>(
      { op: 'warpRect', width: photo.width, height: photo.height, H, rect, scale },
      photo
    );
    return { width: json.width, height: json.height, data: new Uint8ClampedArray(bin.buffer, bin.byteOffset, bin.byteLength) };
  }
}

/** Compile and start the module from its bytes or its URL. */
export async function loadCore(source: BufferSource | string | URL): Promise<TsekCore> {
  let instance: WebAssembly.Instance;
  if (typeof source === 'string' || source instanceof URL) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`Couldn’t load the Tsek core (${res.status})`);
    if (WebAssembly.instantiateStreaming && res.headers.get('content-type')?.includes('application/wasm')) {
      instance = (await WebAssembly.instantiateStreaming(res, {})).instance;
    } else {
      instance = (await WebAssembly.instantiate(await res.arrayBuffer(), {})).instance;
    }
  } else {
    instance = (await WebAssembly.instantiate(source, {})).instance;
  }
  const core = new TsekCore(instance);
  const v = core.version();
  if (v.api !== WASM_API) throw new Error(`Tsek core speaks API ${v.api}, the app expects ${WASM_API}`);
  return core;
}
