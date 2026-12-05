import fc from 'fast-check';
import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cropPng, decodePng, encodePng } from '../scripts/png-crop.mjs';

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Encodes a PNG with arbitrary per-row PNG filters (0..4) independently of png-crop.mjs's encoder. */
function filteredPng(width, height, channels, rows, rowFilters) {
  const plain = encodePng({ width, height, colour: channels === 4 ? 6 : 2, rows });
  const stride = width * channels;
  const lines = rows.map((row, y) => {
    const filter = rowFilters[y];
    const previous = y ? rows[y - 1] : new Uint8Array(stride);
    const out = new Uint8Array(stride + 1);
    out[0] = filter;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? row[i - channels] : 0;
      const up = previous[i];
      const upLeft = i >= channels ? previous[i - channels] : 0;
      const estimate = left + up - upLeft;
      const [a, b, c] = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - upLeft)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : upLeft;
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter];
      out[i + 1] = (row[i] - predictor) & 0xff;
    }
    return out;
  });
  const header = plain.subarray(0, 33);
  const data = Buffer.from(zlibSync(Buffer.concat(lines)));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const type = Buffer.from('IDAT');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([header, length, type, data, crc, plain.subarray(plain.length - 12)]);
}

const imageAndRectArb = fc
  .record({
    width: fc.integer({ min: 1, max: 32 }),
    height: fc.integer({ min: 1, max: 32 }),
    channels: fc.constantFrom(3, 4),
  })
  .chain(({ width, height, channels }) =>
    fc.record({
      width: fc.constant(width),
      height: fc.constant(height),
      channels: fc.constant(channels),
      rows: fc.array(fc.uint8Array({ minLength: width * channels, maxLength: width * channels }), {
        minLength: height,
        maxLength: height,
      }),
      filters: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: height, maxLength: height }),
      rect: fc.record({
        x: fc.double({ min: -10, max: width + 10, noNaN: true, noDefaultInfinity: true }),
        y: fc.double({ min: -10, max: height + 10, noNaN: true, noDefaultInfinity: true }),
        width: fc.double({ min: -5, max: width + 15, noNaN: true, noDefaultInfinity: true }),
        height: fc.double({ min: -5, max: height + 15, noNaN: true, noDefaultInfinity: true }),
      }),
    }),
  );

describe('png-crop properties', () => {
  it('decodes all 5 row filters and crops exactly to the clamped subrectangle', () => {
    fc.assert(
      fc.property(imageAndRectArb, ({ width, height, channels, rows, filters, rect }) => {
        const png = filteredPng(width, height, channels, rows, filters);
        const decoded = decodePng(png);
        expect([decoded.width, decoded.height, decoded.channels]).toEqual([width, height, channels]);
        expect(decoded.rows.map((r) => [...r])).toEqual(rows.map((r) => [...r]));

        const left = Math.max(0, Math.round(rect.x));
        const top = Math.max(0, Math.round(rect.y));
        const right = Math.min(width, Math.round(rect.x + rect.width));
        const bottom = Math.min(height, Math.round(rect.y + rect.height));

        if (right <= left || bottom <= top) {
          expect(() => cropPng(png, rect)).toThrow('outside the image');
        } else {
          const cropped = decodePng(cropPng(png, rect));
          expect(cropped.width).toBe(right - left);
          expect(cropped.height).toBe(bottom - top);
          expect(cropped.channels).toBe(channels);
          const expectedRows = rows
            .slice(top, bottom)
            .map((row) => [...row.subarray(left * channels, right * channels)]);
          expect(cropped.rows.map((r) => [...r])).toEqual(expectedRows);
        }
      }),
      { numRuns: 100 },
    );
  });
});
