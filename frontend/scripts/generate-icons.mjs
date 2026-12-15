import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, '../public');

// Precomputed CRC32 lookup table for PNG chunk checksums
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = data.length;
  const buf = Buffer.alloc(12 + len);
  buf.writeUInt32BE(len, 0);
  buf.write(type, 4, 4, 'ascii');
  data.copy(buf, 8);
  const crc = crc32(buf.subarray(4, 8 + len));
  buf.writeUInt32BE(crc, 8 + len);
  return buf;
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = ((px - ax) * vx + (py - ay) * vy) / len2;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

function distToArc(px, py) {
  // Circle center (32, 35.1), r = 14.5, sweep clockwise from +12 deg (0.20944 rad) to +270 deg (-90 deg)
  const cx = 32;
  const cy = 35.1;
  const r = 14.5;
  const dx = px - cx;
  const dy = py - cy;
  let angle = Math.atan2(dy, dx); // (-pi, pi]
  // Gap is (-pi/2, +0.20944)
  const startAngle = (12 * Math.PI) / 180;
  const endAngle = -Math.PI / 2;
  const inGap = angle > endAngle && angle < startAngle;
  if (!inGap) {
    return Math.abs(Math.hypot(dx, dy) - r);
  }
  const dStart = Math.hypot(px - 46.183, py - 38.115);
  const dEnd = Math.hypot(px - 32, py - 20.6);
  return Math.min(dStart, dEnd);
}

function blendOver(dstR, dstG, dstB, dstA, srcR, srcG, srcB, srcA) {
  const a = srcA + dstA * (1 - srcA);
  if (a <= 0) return [0, 0, 0, 0];
  return [
    (srcR * srcA + dstR * dstA * (1 - srcA)) / a,
    (srcG * srcA + dstG * dstA * (1 - srcA)) / a,
    (srcB * srcA + dstB * dstA * (1 - srcA)) / a,
    a,
  ];
}

function sampleMark(u, v, { fullBleed }) {
  // Base coral gradient: (6, 4) #FF7256 -> (58, 62) #F0472B
  const gx = 52;
  const gy = 58;
  let gt = ((u - 6) * gx + (v - 4) * gy) / (gx * gx + gy * gy);
  if (gt < 0) gt = 0;
  if (gt > 1) gt = 1;
  const bgR = 255 + (240 - 255) * gt;
  const bgG = 114 + (71 - 114) * gt;
  const bgB = 86 + (43 - 86) * gt;

  let r = bgR;
  let g = bgG;
  let b = bgB;
  let a = 1;

  if (!fullBleed) {
    const tileDist = sdRoundedBox(u, v, 32, 32, 30, 30, 16);
    if (tileDist > 0.25) return [0, 0, 0, 0];

    // Subtle inner rim highlight
    const rimDist = Math.abs(sdRoundedBox(u, v, 32, 32, 29.25, 29.25, 15.25));
    if (rimDist <= 0.75) {
      [r, g, b, a] = blendOver(r, g, b, a, 255, 255, 255, 0.22);
    }
  }

  // Top-left registration fiducial: x=[11.5, 19], y=[11.5, 19], rx=2.2
  if (sdRoundedBox(u, v, 15.25, 15.25, 3.75, 3.75, 2.2) <= 0) {
    [r, g, b, a] = blendOver(r, g, b, a, 255, 251, 245, 0.92);
  }

  // Open OMR bubble arc (strokeWidth = 3.6 -> half-width 1.8)
  if (distToArc(u, v) <= 1.8) {
    [r, g, b, a] = blendOver(r, g, b, a, 255, 251, 245, 0.34);
  }

  // Breakout check (strokeWidth = 5.4 -> half-width 2.7)
  const d1 = distToSegment(u, v, 23.2, 34.8, 29.6, 41.2);
  const d2 = distToSegment(u, v, 29.6, 41.2, 51.2, 17.5);
  if (Math.min(d1, d2) <= 2.7) {
    [r, g, b, a] = blendOver(r, g, b, a, 255, 251, 245, 1.0);
  }

  return [r, g, b, a];
}

function renderIcon(size, options) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4; // 4x4 supersampling for clean anti-aliased edges
  const invSs2 = 1 / (ss * ss);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < ss; sy += 1) {
        const py = y + (sy + 0.5) / ss;
        const v = (py / size) * 64;
        for (let sx = 0; sx < ss; sx += 1) {
          const px = x + (sx + 0.5) / ss;
          const u = (px / size) * 64;
          const [sr, sg, sb, sa] = sampleMark(u, v, options);
          accR += sr * sa;
          accG += sg * sa;
          accB += sb * sa;
          accA += sa;
        }
      }

      const avgA = accA * invSs2;
      const idx = (y * size + x) * 4;
      if (avgA > 0) {
        rgba[idx] = Math.round(accR / accA);
        rgba[idx + 1] = Math.round(accG / accA);
        rgba[idx + 2] = Math.round(accB / accA);
        rgba[idx + 3] = Math.round(avgA * 255);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'apple-touch-icon.png', size: 180, fullBleed: true },
  { file: 'icon-192.png', size: 192, fullBleed: false },
  { file: 'icon-512.png', size: 512, fullBleed: false },
];

for (const target of targets) {
  const png = renderIcon(target.size, { fullBleed: target.fullBleed });
  const outPath = resolve(publicDir, target.file);
  writeFileSync(outPath, png);
  console.log(`Wrote ${target.file} (${target.size}x${target.size}, ${png.length} bytes)`);
}
