import { inflateSync } from 'node:zlib';

export interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly channels: 3 | 4;
  readonly data: Uint8Array;
}

export interface VisualDiffResult {
  readonly passed: boolean;
  readonly width: number;
  readonly height: number;
  readonly dimensionMismatch: boolean;
  readonly totalPixels: number;
  readonly mismatchedPixels: number;
  readonly diffRatio: number;
  readonly maxDiffRatio: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Zero-dependency decoder for standard 8-bit RGB/RGBA non-interlaced PNG buffers
 * (the exact format Playwright emits from `page.screenshot()`).
 */
export function decodePng(buffer: Uint8Array): DecodedPng {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 33 || PNG_SIGNATURE.some((b, i) => buf[i] !== b)) {
    throw new Error('Invalid PNG signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) throw new Error('Truncated PNG chunk');

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height) throw new Error('Missing PNG IHDR dimensions');
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace})`);
  }

  const channels: 3 | 4 = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idatChunks));
  if (raw.length < height * (stride + 1)) {
    throw new Error('Decompressed PNG data shorter than expected');
  }

  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const left = x >= channels ? out[rowOut + x - channels] : 0;
      const up = y > 0 ? out[rowOut - stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? out[rowOut - stride + x - channels] : 0;

      let recon: number;
      if (filter === 0) recon = val;
      else if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      else throw new Error(`Unsupported PNG scanline filter ${filter}`);

      out[rowOut + x] = recon;
    }
  }

  return { width, height, channels, data: out };
}

/**
 * Compares two PNG screenshots pixel-by-pixel with configurable per-channel tolerance
 * and maximum allowed mismatch ratio.
 */
export function comparePngBuffers(
  baseline: Uint8Array,
  candidate: Uint8Array,
  options: { maxDiffRatio?: number; channelTolerance?: number } = {},
): VisualDiffResult {
  const maxDiffRatio = options.maxDiffRatio ?? 0.001;
  const tolerance = options.channelTolerance ?? 2;
  const a = decodePng(baseline);
  const b = decodePng(candidate);

  if (a.width !== b.width || a.height !== b.height) {
    const totalPixels = Math.max(a.width * a.height, b.width * b.height);
    return {
      passed: false,
      width: b.width,
      height: b.height,
      dimensionMismatch: true,
      totalPixels,
      mismatchedPixels: totalPixels,
      diffRatio: 1,
      maxDiffRatio,
    };
  }

  const totalPixels = a.width * a.height;
  let mismatchedPixels = 0;
  for (let i = 0; i < totalPixels; i++) {
    const idxA = i * a.channels;
    const idxB = i * b.channels;
    const dr = Math.abs(a.data[idxA] - b.data[idxB]);
    const dg = Math.abs(a.data[idxA + 1] - b.data[idxB + 1]);
    const db = Math.abs(a.data[idxA + 2] - b.data[idxB + 2]);
    const da = a.channels === 4 && b.channels === 4 ? Math.abs(a.data[idxA + 3] - b.data[idxB + 3]) : 0;
    if (dr > tolerance || dg > tolerance || db > tolerance || da > tolerance) {
      mismatchedPixels++;
    }
  }

  const diffRatio = totalPixels ? Math.round((mismatchedPixels / totalPixels) * 1_000_000) / 1_000_000 : 0;
  return {
    passed: diffRatio <= maxDiffRatio,
    width: a.width,
    height: a.height,
    dimensionMismatch: false,
    totalPixels,
    mismatchedPixels,
    diffRatio,
    maxDiffRatio,
  };
}
