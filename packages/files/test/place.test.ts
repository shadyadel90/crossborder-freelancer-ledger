import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutPlace } from "../src/place.ts";

const PLACE = "30.0444N 31.2357E";
const part = (marker: number, body: Buffer | string) => { const b = typeof body === "string" ? Buffer.from(body, "latin1") : body, size = Buffer.alloc(2); size.writeUInt16BE(b.length + 2); return Buffer.concat([Buffer.from([0xff, marker]), size, b]); };
/** An Exif part that says which way is up, with more after it. */
const exif = (turn: number, little = false, more = PLACE) => {
  const head = little ? [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0] : [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0];
  return part(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from(head), Buffer.from(more)]));
};
const soi = Buffer.from([0xff, 0xd8]), eoi = Buffer.from([0xff, 0xd9]), jfif = part(0xe0, "JFIF\0"), colours = part(0xe2, "ICC_PROFILE\0"), table = part(0xdb, "table");
/** A picture that holds a stuffed byte, a restart and a second scan. */
const picture = Buffer.concat([part(0xda, "scan"), Buffer.from([1, 0xff, 0, 2, 0xff, 0xd3, 3]), part(0xc4, "table"), part(0xda, "scan"), Buffer.from([4, 5])]);

test("a photo loses its place and keeps the picture, its colours and the way it is turned", () => {
  const plain = Buffer.concat([soi, jfif, colours, table, picture, eoi]);
  assert.deepEqual(withoutPlace("image/jpeg", plain), plain);
  for (const little of [false, true]) {
    const photo = Buffer.concat([soi, exif(6, little), part(0xe1, `http://ns.adobe.com/xap/1.0/\0${PLACE}`), part(0xed, PLACE), part(0xe2, "MPF\0"), part(0xfe, PLACE), jfif, colours, table, picture, eoi, soi, exif(1), eoi]);
    const clean = withoutPlace("image/jpeg", photo);
    assert.deepEqual(clean, Buffer.concat([soi, exif(6, false, ""), jfif, colours, table, picture, eoi]));
    assert.deepEqual(withoutPlace("image/jpeg", clean), clean);
  }
  assert.deepEqual(withoutPlace("image/jpeg", Buffer.concat([soi, exif(1), table, picture, eoi])), Buffer.concat([soi, table, picture, eoi]));
});
test("a PNG loses its notes, and a file cut short does not break this", () => {
  const chunk = (kind: string, body: string) => { const size = Buffer.alloc(4); size.writeUInt32BE(body.length); return Buffer.concat([size, Buffer.from(kind + body), Buffer.alloc(4)]); };
  const start = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), head = chunk("IHDR", "head"), data = chunk("IDAT", "data"), end = chunk("IEND", "");
  assert.deepEqual(withoutPlace("image/png", Buffer.concat([start, head, chunk("eXIf", PLACE), chunk("iTXt", PLACE), data, end, Buffer.from(PLACE)])), Buffer.concat([start, head, data, end]));
  const photo = Buffer.concat([soi, exif(6), jfif, table, picture, eoi]);
  for (let n = 3; n < photo.length; n++) assert.ok(withoutPlace("image/jpeg", photo.subarray(0, n)).length >= 2);
  const csv = Buffer.from("Date,Amount");
  assert.equal(withoutPlace("text/csv", csv), csv);
});
