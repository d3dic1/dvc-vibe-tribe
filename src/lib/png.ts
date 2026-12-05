import "server-only";
import { PNG } from "pngjs";
import { TEMPLATE } from "./spec";

export class PngError extends Error {}

/**
 * Checks an uploaded room image against the template: a square PNG with a real
 * alpha channel, a transparent background and something drawn on the footprint.
 * Returns a normalised 1024 x 1024 PNG.
 */
export function validateRoomPng(buf: Uint8Array): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 8 || sig.some((b, i) => buf[i] !== b)) throw new PngError("That file is not a PNG. Export the room as a PNG with transparency.");
  if (buf.length > 6 * 1024 * 1024) throw new PngError("The PNG is larger than 6 MB. Export it at 1024 x 1024.");
  let png: PNG;
  try {
    png = PNG.sync.read(Buffer.from(buf));
  } catch {
    throw new PngError("The PNG could not be read. Re-export it and try again.");
  }
  const { width: w, height: h, data } = png;
  if (w !== h) throw new PngError(`The PNG is ${w} x ${h}. Rooms are square: export at 1024 x 1024.`);
  if (w < 512 || w > 2048) throw new PngError(`The PNG is ${w} px wide. Export at 1024 x 1024.`);
  let transparent = 0;
  let opaque = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 0) transparent++;
    else if (data[i] > 200) opaque++;
  }
  const total = w * h;
  if (transparent === 0) throw new PngError("The PNG has no transparent pixels. Remove the background so only the room is left.");
  // The four corners sit outside the footprint and must be clear.
  const alphaAt = (x: number, y: number) => data[(y * w + x) * 4 + 3];
  const corners = [alphaAt(0, 0), alphaAt(w - 1, 0), alphaAt(0, Math.floor(h * 0.3)), alphaAt(w - 1, Math.floor(h * 0.3))];
  if (corners.some((a) => a > 10)) throw new PngError("The corners of the PNG are not transparent. Keep everything outside the room fully clear.");
  if (transparent / total < 0.2) throw new PngError("Less than a fifth of the PNG is transparent. Draw only the room on the footprint.");
  if (opaque / total < 0.05) throw new PngError("The PNG is almost empty. Draw the room on the floor diamond from the art sheet.");
  if (w === TEMPLATE.png.width) return buf;
  // Resample to 1024 so every room shares the same scale.
  const out = new PNG({ width: 1024, height: 1024 });
  const s = w / 1024;
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++) {
      const sx = Math.min(w - 1, Math.floor(x * s));
      const sy = Math.min(h - 1, Math.floor(y * s));
      const si = (sy * w + sx) * 4;
      const di = (y * 1024 + x) * 4;
      out.data[di] = data[si];
      out.data[di + 1] = data[si + 1];
      out.data[di + 2] = data[si + 2];
      out.data[di + 3] = data[si + 3];
    }
  return new Uint8Array(PNG.sync.write(out));
}
