import { PNG } from "pngjs";
import { TEMPLATE } from "@/lib/spec";

export const dynamic = "force-static";

/** A transparent 1024 x 1024 guide: the floor diamond, slab, grid and the mainframe screen area. */
export async function GET() {
  const W = 1024;
  const png = new PNG({ width: W, height: W });
  const put = (x: number, y: number, c: [number, number, number, number]) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= W) return;
    const i = (y * W + x) * 4;
    const a = c[3] / 255;
    const ea = png.data[i + 3] / 255;
    const oa = a + ea * (1 - a);
    for (let k = 0; k < 3; k++) png.data[i + k] = Math.round((c[k] * a + png.data[i + k] * ea * (1 - a)) / (oa || 1));
    png.data[i + 3] = Math.round(oa * 255);
  };
  const fillPoly = (pts: [number, number][], c: [number, number, number, number]) => {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y >= y1 && y < y2) || (y >= y2 && y < y1)) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k]); x <= xs[k + 1]; x++) put(x, y, c);
    }
  };
  const line = (a: [number, number], b: [number, number], c: [number, number, number, number], w = 3, dash = 0) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let i = 0; i <= n; i++) {
      if (dash && Math.floor(i / dash) % 2) continue;
      const x = a[0] + ((b[0] - a[0]) * i) / n;
      const y = a[1] + ((b[1] - a[1]) * i) / n;
      for (let dx = -w / 2; dx <= w / 2; dx++) for (let dy = -w / 2; dy <= w / 2; dy++) put(x + dx, y + dy, c);
    }
  };
  const f = TEMPLATE.floor;
  const chalk: [number, number, number, number] = [45, 35, 70, 255]; // plum guide lines
  fillPoly([[0, 704], [512, 960], [512, 1024], [0, 768]], [42, 52, 80, 255]);
  fillPoly([[1024, 704], [512, 960], [512, 1024], [1024, 768]], [27, 35, 56, 255]);
  fillPoly([f.top, f.right, f.bottom, f.left] as [number, number][], [27, 36, 56, 255]);
  for (let k = 1; k < 4; k++) {
    line([512 + k * 128, 448 + k * 64], [k * 128, 704 + k * 64], [239, 232, 216, 70], 2, 10);
    line([512 - k * 128, 448 + k * 64], [1024 - k * 128, 704 + k * 64], [239, 232, 216, 70], 2, 10);
  }
  const edge: [number, number][] = [f.top, f.right, f.bottom, f.left] as [number, number][];
  for (let i = 0; i < 4; i++) line(edge[i], edge[(i + 1) % 4], chalk, 4);
  line([0, 704], [0, 768], chalk, 4);
  line([1023, 704], [1023, 768], chalk, 4);
  line([512, 960], [512, 1023], chalk, 4);
  line([0, 768], [512, 1023], chalk, 4);
  line([512, 1023], [1023, 768], chalk, 4);
  const m = TEMPLATE.mainframePngHotspot;
  fillPoly([[m.x, m.y], [m.x + m.width, m.y], [m.x + m.width, m.y + m.height], [m.x, m.y + m.height]], [111, 211, 194, 110]);
  const out = PNG.sync.write(png);
  return new Response(new Uint8Array(out), { headers: { "content-type": "image/png", "content-disposition": 'inline; filename="vibe-tribe-room-template.png"' } });
}
