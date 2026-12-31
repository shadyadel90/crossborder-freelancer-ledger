import type { MediaType } from "./index.ts";

/** What a camera or an editor writes beside a picture can hold the place it was taken. The picture itself, its colours and the way it is turned stay. */
export function withoutPlace(mediaType: MediaType, bytes: Buffer): Buffer {
  return mediaType === "image/jpeg" ? jpeg(bytes) : mediaType === "image/png" ? png(bytes) : bytes;
}

/** Leaves out Exif, XMP, IPTC, comments and whatever follows the picture, such as a second one with an Exif of its own. A part that makes no sense ends the search, and the rest stays as it came. */
function jpeg(b: Buffer): Buffer {
  const out = [b.subarray(0, 2)];
  let i = 2;
  while (i + 2 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]!;
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd9) { out.push(b.subarray(i, i + 2)); return Buffer.concat(out); }
    const size = i + 4 <= b.length ? b.readUInt16BE(i + 2) : 0;
    let end = i + 2 + size;
    if (size < 2 || end > b.length) break;
    // The picture follows this part without a length. It ends at the next marker that is not a restart.
    if (marker === 0xda) while (end < b.length && !(b[end] === 0xff && end + 1 < b.length && b[end + 1] !== 0 && b[end + 1] !== 0xff && (b[end + 1]! & 0xf8) !== 0xd0)) end += 1;
    const part = b.subarray(i, end), is = (name: string) => part.toString("latin1", 4, 4 + name.length) === name;
    if (marker === 0xe1 && is("Exif\0\0")) { const turn = turned(part.subarray(10)); if (turn > 1 && turn < 9) out.push(onlyTurned(turn)); }
    else if (![0xe1, 0xed, 0xfe].includes(marker) && !(marker === 0xe2 && is("MPF\0"))) out.push(part);
    i = end;
  }
  return Buffer.concat([...out, b.subarray(i)]);
}
/** Phones store a photo as the sensor saw it, and say here which way is up. */
function turned(tiff: Buffer): number {
  try {
    const little = tiff.toString("latin1", 0, 2) === "II", two = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at)), start = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let n = 0; n < two(start); n++) if (two(start + 2 + n * 12) === 0x0112) return two(start + 10 + n * 12);
  } catch { /* cut short */ }
  return 1;
}
const onlyTurned = (turn: number) => Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0MM"), 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);

function png(b: Buffer): Buffer {
  const out = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const end = i + 12 + b.readUInt32BE(i), kind = b.toString("latin1", i + 4, i + 8);
    if (end > b.length) break;
    if (!["eXIf", "tEXt", "zTXt", "iTXt"].includes(kind)) out.push(b.subarray(i, end));
    i = end;
    if (kind === "IEND") return Buffer.concat(out);
  }
  return Buffer.concat([...out, b.subarray(i)]);
}
