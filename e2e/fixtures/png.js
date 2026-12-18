// @ts-check
// PNGs made in the test, as data URLs, so the repository holds no logo image.
import { crc32, deflateSync } from 'node:zlib';

const PREFIX = 'data:image/png;base64,';
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** @param {number} width @param {number} height */
function header(width, height) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.set([8, 2, 0, 0, 0], 8);
  return chunk('IHDR', data);
}

/** One colour's rows, compressed. @param {number} width @param {number} height @param {[number, number, number]} colour */
const pixels = (width, height, colour) => deflateSync(Buffer.concat(Array(height).fill(Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(colour).flat())]))));

/** @param {Buffer[]} chunks */
const url = (...chunks) => PREFIX + Buffer.concat([SIGNATURE, ...chunks]).toString('base64');
const END = chunk('IEND', Buffer.alloc(0));

/**
 * A PNG of one colour.
 * @param {number} width
 * @param {number} height
 * @param {[number, number, number]} colour
 */
export const png = (width, height, colour) => url(header(width, height), chunk('IDAT', pixels(width, height, colour)), END);

const DATA = pixels(60, 20, [255, 0, 255]);
/** Images the schema takes and a browser can't read, or can read only in part. */
export const UNDECODABLE = {
  'a signature alone': url(),
  'a signature, then bytes that are no image': url(Buffer.alloc(50, 7)),
  'a damaged header': url(Buffer.concat([Buffer.from([0, 0, 0, 13]), Buffer.from('IHDR', 'latin1'), Buffer.alloc(50, 7)])),
  'a whole header, then data that stops early': url(header(60, 20), chunk('IDAT', DATA.subarray(0, -8)), END),
  'a whole header, then data that is no image': url(header(60, 20), chunk('IDAT', Buffer.alloc(40, 7)), END),
  'a header taller than its data': url(header(60, 30), chunk('IDAT', DATA), END),
};
