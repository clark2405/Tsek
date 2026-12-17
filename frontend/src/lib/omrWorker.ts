// Reads Tsek sheets with the Rust core (WebAssembly), off the main thread, so
// the screen stays responsive while a photo is read. See lib/omrEngine.ts.

/// <reference lib="webworker" />

import { cropBoxes } from '../core/sheetLayout';
import type { Exam } from '../core/types';
import { loadCore, type TsekCore } from '../core/wasm';
import type { WorkerReply, WorkerRequest } from './omrEngine';

declare const self: DedicatedWorkerGlobalScope;

let core: TsekCore | null = null;

function reply(msg: WorkerReply, transfer: Transferable[] = []) {
  self.postMessage(msg, transfer);
}

function scan(id: number, exam: Pick<Exam, 'id' | 'items'>, width: number, height: number, data: ArrayBuffer) {
  if (!core) throw new Error('The Rust core isn’t loaded');
  const photo = core.loadPhoto({ width, height, data: new Uint8Array(data) });
  try {
    const t0 = performance.now();
    const res = core.readSheet(photo, exam);
    const readMs = performance.now() - t0;
    if (!res.ok) {
      reply({ id, type: 'scan', res, crops: null, readMs });
      return;
    }
    const boxes = cropBoxes(res.layoutPage);
    const name = core.warpRect(photo, res.H, boxes.name, 5);
    const items = boxes.items.map(([item, rect]) => [item, core!.warpRect(photo, res.H, rect, 5)] as const);
    const transfer = [name.data.buffer, ...items.map(([, img]) => img.data.buffer)];
    reply({ id, type: 'scan', res, crops: { name, items: items.map(([i, img]) => [i, img]) }, readMs }, transfer);
  } finally {
    core.freePhoto(photo);
  }
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      core = await loadCore(msg.url);
      reply({ id: msg.id, type: 'ready', version: core.version().crate });
    } else {
      scan(msg.id, msg.exam, msg.width, msg.height, msg.data);
    }
  } catch (err) {
    reply({ id: msg.id, type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
