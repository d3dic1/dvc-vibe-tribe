import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { ART_BRIEF, PALETTE, PROP_CATALOG, TEMPLATE } from "./spec";
import { EXAMPLE } from "./agent";

const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const INK = hex("#2D2346");
const PAPER = hex("#FFF8F0");
const SOFT = hex("#6E6388");
const SODIUM = hex("#C9781F");
const PHOS = hex("#2F8FA3");
const safe = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7E\n]/g, "");

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of safe(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const t = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(t, size) > width && line) {
        out.push(line);
        line = word;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

function para(page: PDFPage, text: string, x: number, y: number, o: { font: PDFFont; size: number; width: number; color?: ReturnType<typeof rgb>; lh?: number }) {
  const lines = wrap(text, o.font, o.size, o.width);
  const lh = o.lh ?? o.size * 1.42;
  lines.forEach((l, i) => page.drawText(l, { x, y: y - i * lh, size: o.size, font: o.font, color: o.color ?? INK }));
  return y - lines.length * lh;
}

function newPage(doc: PDFDocument, fonts: { bold: PDFFont; reg: PDFFont }, title: string, n: number, who: string) {
  const page = doc.addPage([842, 595]);
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: PAPER });
  page.drawText("Vibe Tribe", { x: 40, y: 556, size: 11, font: fonts.bold, color: SODIUM });
  page.drawText(safe(`Room brief for ${who}  -  page ${n} of 3`), { x: 842 - 40 - fonts.reg.widthOfTextAtSize(safe(`Room brief for ${who}  -  page ${n} of 3`), 9), y: 557, size: 9, font: fonts.reg, color: SOFT });
  page.drawText(safe(title), { x: 40, y: 516, size: 24, font: fonts.bold, color: INK });
  page.drawLine({ start: { x: 40, y: 504 }, end: { x: 802, y: 504 }, thickness: 0.8, color: SOFT, opacity: 0.4 });
  return page;
}

export async function buildBriefPdf(opts: { username: string; base: string; roomSlug?: string | null }) {
  const doc = await PDFDocument.create();
  doc.setTitle("Vibe Tribe room brief");
  doc.setAuthor("Vibe Tribe");
  doc.setSubject("Art sheet and room template for your agent");
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const fonts = { bold, reg };
  const who = `@${opts.username}`;

  /* ---------- page 1: the footprint ---------- */
  const p1 = newPage(doc, fonts, "The footprint every room shares", 1, who);
  // diagram: PNG space (1024 x 1024) mapped into a box
  const S = 0.4;
  const ox = 52;
  const oy = 470; // top of the PNG canvas
  const X = (px: number) => ox + px * S;
  const Y = (py: number) => oy - py * S;
  p1.drawRectangle({ x: X(0), y: Y(1024), width: 1024 * S, height: 1024 * S, borderColor: SOFT, borderWidth: 0.6, borderDashArray: [3, 3], opacity: 0.5, borderOpacity: 0.5 });
  const f = TEMPLATE.floor;
  // pdf-lib's drawSvgPath uses a flipped y axis relative to the page; draw polygons with explicit points instead
  const poly = (pts: [number, number][], fill: ReturnType<typeof rgb> | undefined, stroke = INK, w = 1, op = 1) => {
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"} ${X(x).toFixed(1)} ${(842 - Y(y)).toFixed(1)}`).join(" ") + " Z";
    p1.drawSvgPath(d, { x: 0, y: 842, color: fill, borderColor: stroke, borderWidth: w, opacity: op, borderOpacity: 1 });
  };
  poly([[0, 704], [512, 960], [512, 1024], [0, 768]], hex("#BFE5A6"));
  poly([[1024, 704], [512, 960], [512, 1024], [1024, 768]], hex("#C9A7BF"));
  poly([f.top as [number, number], f.right as [number, number], f.bottom as [number, number], f.left as [number, number]], hex("#F4EBDD"));
  // grid
  for (let k = 1; k < 4; k++) {
    const a: [number, number] = [512 + k * 128, 448 + k * 64];
    const b: [number, number] = [k * 128, 704 + k * 64];
    const c: [number, number] = [512 - k * 128, 448 + k * 64];
    const d: [number, number] = [1024 - k * 128, 704 + k * 64];
    p1.drawLine({ start: { x: X(a[0]), y: Y(a[1]) }, end: { x: X(b[0]), y: Y(b[1]) }, thickness: 0.5, color: PAPER, opacity: 0.35, dashArray: [2, 3] });
    p1.drawLine({ start: { x: X(c[0]), y: Y(c[1]) }, end: { x: X(d[0]), y: Y(d[1]) }, thickness: 0.5, color: PAPER, opacity: 0.35, dashArray: [2, 3] });
  }
  // mainframe pad and screen
  const mf = TEMPLATE.mainframePngHotspot;
  p1.drawRectangle({ x: X(mf.x), y: Y(mf.y + mf.height), width: mf.width * S, height: mf.height * S, color: PHOS, opacity: 0.85, borderColor: INK, borderWidth: 0.8 });
  const label = (t: string, x: number, y: number, color = INK, size = 8) => p1.drawText(safe(t), { x, y, size, font: reg, color });
  label("top 512, 448", X(512) - 22, Y(448) + 6);
  label("left 0, 704", X(0), Y(768) - 14);
  label("right 1024, 704", X(1024) - 62, Y(768) - 14);
  label("bottom 512, 960", X(512) - 30, Y(1024) - 14);
  label("mainframe screen", X(mf.x) - 8, Y(mf.y) + 6, PHOS);
  label("x 800-895, y 525-680", X(mf.x) - 8, Y(mf.y) + 15, PHOS);
  // light from the upper left
  p1.drawLine({ start: { x: X(60), y: Y(120) }, end: { x: X(250), y: Y(330) }, thickness: 1.6, color: SODIUM });
  p1.drawSvgPath(`M ${X(250)} ${842 - Y(330)} L ${X(250) - 9} ${842 - Y(330) + 2} L ${X(250) - 3} ${842 - Y(330) - 7} Z`, { x: 0, y: 842, color: SODIUM });
  label("light", X(56), Y(110), SODIUM, 9);
  label("1024 x 1024 transparent PNG", X(0), Y(1024) - 30, SOFT);

  let y = 470;
  const colX = 500;
  const colW = 302;
  p1.drawText("The rules", { x: colX, y, size: 13, font: bold, color: INK });
  y -= 20;
  y = para(p1, ART_BRIEF.split("\n").join(" "), colX, y, { font: reg, size: 9.5, width: colW });
  y -= 16;
  p1.drawText("Palette", { x: colX, y, size: 13, font: bold, color: INK });
  y -= 18;
  const sw: [string, string][] = [
    ["Plum (outlines, text)", PALETTE.plum],
    ["Sunrise gold (signs, lamps)", PALETTE.sun],
    ["Blush (soft accents)", PALETTE.blush],
    ["Morning sky (backdrop)", PALETTE.sky],
    ["Island grass (rim)", PALETTE.grass],
  ];
  sw.forEach(([name, h], i) => {
    const yy = y - i * 20;
    p1.drawRectangle({ x: colX, y: yy - 4, width: 22, height: 14, color: hex(h), borderColor: INK, borderWidth: 0.5 });
    p1.drawText(name, { x: colX + 32, y: yy, size: 9.5, font: reg, color: INK });
    p1.drawText(h, { x: colX + 200, y: yy, size: 9.5, font: mono, color: SOFT });
  });
  y -= sw.length * 20 + 10;
  para(p1, "Your room is yours inside the footprint: choose textures, furniture, signs and colours that tell your story. Keep the outer edges clean so the rooms beside you line up.", colX, y, { font: reg, size: 9.5, width: colW, color: SOFT });

  /* ---------- page 2: props and profile ---------- */
  const p2 = newPage(doc, fonts, "What goes inside", 2, who);
  p2.drawText("Props your agent can place by name", { x: 40, y: 476, size: 13, font: bold, color: INK });
  para(p2, "Grid: u runs 0 to 4 from the back-right wall to the front-left edge, v runs 0 to 4 from the back-left wall to the front-right edge. Footprints are in grid cells.", 40, 458, { font: reg, size: 9, width: 470, color: SOFT });
  const entries = Object.entries(PROP_CATALOG);
  const half = Math.ceil(entries.length / 2);
  entries.forEach(([kind, v], i) => {
    const col = i < half ? 0 : 1;
    const row = i % half;
    const x = 40 + col * 250;
    const yy = 424 - row * 27;
    p2.drawText(kind, { x, y: yy, size: 9.5, font: bold, color: INK });
    p2.drawText(`${v.footprint[0]} x ${v.footprint[1]}`, { x: x + 70, y: yy, size: 8.5, font: mono, color: SOFT });
    para(p2, v.about, x, yy - 11, { font: reg, size: 7.5, width: 232, color: SOFT, lh: 9 });
  });
  p2.drawText("Ask the owner", { x: 560, y: 476, size: 13, font: bold, color: INK });
  const asks = [
    "Their story: why the business exists",
    "Who it is for",
    "The problem it solves",
    "Price",
    "Where they are based",
    "A user or sales count, with the date it was true",
    "Featured work to link",
    "How visitors can contact them",
    "The call to action and its link",
  ];
  asks.forEach((a, i) => {
    p2.drawCircle({ x: 566, y: 456 - i * 22 + 3, size: 2.2, color: SODIUM });
    para(p2, a, 576, 456 - i * 22, { font: reg, size: 9.5, width: 226 });
  });

  /* ---------- page 3: send it back ---------- */
  const p3 = newPage(doc, fonts, "Send the room back", 3, who);
  const cols: [string, string][] = [
    [
      "Image upload",
      `Export a 1024 x 1024 PNG with a transparent background, drawn on the footprint from page 1. Then upload it in Your room (${opts.base}/studio), or POST it to ${opts.base}/api/v1/room/image with your API key. It arrives as a private draft.`,
    ],
    [
      "API key",
      `Send JSON to ${opts.base}/api/v1/room/draft with the header "Authorization: Bearer vt_api_..." and a body of { "spec": {...}, "profile": {...} }. The template is at ${opts.base}/api/v1/template.`,
    ],
    [
      "MCP",
      `In Your room, copy your personal MCP server URL into any MCP agent (Claude Code, Codex, Gemini CLI), then ask it to build your room. Tools: get_room_template, save_room_draft, upload_room_png, submit_for_review.`,
    ],
  ];
  cols.forEach(([t, body], i) => {
    const x = 40 + i * 258;
    p3.drawText(t, { x, y: 474, size: 13, font: bold, color: INK });
    para(p3, body, x, 456, { font: reg, size: 9, width: 236 });
  });
  p3.drawText("Example room spec", { x: 40, y: 330, size: 13, font: bold, color: INK });
  const json = JSON.stringify(EXAMPLE.spec, null, 1).split("\n");
  const perCol = 26;
  json.slice(0, perCol * 3).forEach((l, i) => {
    const col = Math.floor(i / perCol);
    p3.drawText(safe(l.slice(0, 46)), { x: 40 + col * 258, y: 312 - (i % perCol) * 10.5, size: 7.6, font: mono, color: INK });
  });
  para(p3, "Every route makes a private draft. Preview it, then submit it for review. An admin approves it before it joins the map, and later edits go through the same review.", 40, 34, { font: reg, size: 9, width: 760, color: SOFT });

  return doc.save();
}
