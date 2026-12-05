/** Builds EXIF (TIFF) blocks for tests, like the ones phone cameras write. */

const bytesOf = (text: string) => [...new TextEncoder().encode(text)];

export type Value = string | number | [number, number][] | { ifd: number };
export type Tag = [tag: number, type: 2 | 3 | 4 | 5, value: Value];

/** A big-endian TIFF block with IFD0 first; a `{ ifd: n }` value points at group n. */
export function buildTiff(groups: Tag[][]): Uint8Array {
  const size = (type: number, value: Value) => (type === 2 ? (value as string).length + 1 : type === 3 ? 2 : type === 4 ? 4 : (value as [number, number][]).length * 8);
  const ifdAt: number[] = [];
  const dataAt = new Map<Tag, number>();
  let offset = 8;
  for (const group of groups) {
    ifdAt.push(offset);
    offset += 2 + group.length * 12 + 4;
    for (const tag of group) {
      const bytes = size(tag[1], tag[2]);
      if (bytes > 4) {
        dataAt.set(tag, offset);
        offset += bytes + (bytes % 2);
      }
    }
  }
  const out = new Uint8Array(offset);
  const view = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0, 42]);
  view.setUint32(4, 8);
  const writeValue = (at: number, [, type, value]: Tag) => {
    if (type === 2) out.set([...bytesOf(value as string), 0], at);
    else if (type === 3) view.setUint16(at, value as number);
    else if (type === 4) view.setUint32(at, typeof value === "object" && "ifd" in value ? ifdAt[value.ifd]! : (value as number));
    else (value as [number, number][]).forEach(([n, d], i) => (view.setUint32(at + i * 8, n), view.setUint32(at + i * 8 + 4, d)));
  };
  groups.forEach((group, g) => {
    let at = ifdAt[g]!;
    view.setUint16(at, group.length);
    at += 2;
    for (const tag of group) {
      view.setUint16(at, tag[0]);
      view.setUint16(at + 2, tag[1]);
      view.setUint32(at + 4, tag[1] === 2 ? (tag[2] as string).length + 1 : tag[1] === 5 ? (tag[2] as [number, number][]).length : 1);
      const data = dataAt.get(tag);
      if (data === undefined) writeValue(at + 8, tag);
      else {
        view.setUint32(at + 8, data);
        writeValue(data, tag);
      }
      at += 12;
    }
    view.setUint32(at, 0);
  });
  return out;
}

/** What a phone writes: maker, model, orientation, owner, a date, a serial number and where the photo was taken. */
export const PHONE_EXIF = buildTiff([
  [
    [0x010f, 2, "samsung"],
    [0x0110, 2, "SM-A525F"],
    [0x0112, 3, 6],
    [0x013b, 2, "Asha Verma"],
    [0x8769, 4, { ifd: 1 }],
    [0x8825, 4, { ifd: 2 }],
  ],
  [
    [0x9003, 2, "2026:11:30 14:22:01"],
    [0xa431, 2, "R58N123"],
  ],
  [
    [0x0001, 2, "N"],
    [0x0002, 5, [[28, 1], [36, 1], [5004, 100]]],
    [0x0003, 2, "E"],
    [0x0004, 5, [[77, 1], [12, 1], [3240, 100]]],
  ],
]);


/** A JPEG with `tiff` added as its EXIF block, right after the start-of-image marker. */
export function withExif(jpeg: Uint8Array, tiff: Uint8Array): Uint8Array {
  const payload = [...bytesOf("Exif\0\0"), ...tiff];
  const length = payload.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...payload, ...jpeg.subarray(2)]);
}
