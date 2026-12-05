"use client";
import { memo, useMemo } from "react";
import { Sketch } from "./Sketch";
import { drawRoom, type Shape } from "@/lib/art/room";
import { P, SLAB, shade, hashStr } from "@/lib/art/iso";
import { TEMPLATE, type RoomSpec } from "@/lib/spec";

type Props = {
  spec: RoomSpec | null;
  imageUrl?: string | null;
  lift?: number;
  seed: string;
  accent?: string;
};

function towerShapes(lift: number, accent: string): Shape[] {
  if (!lift) return [];
  const tone = "#1B2438";
  const out: Shape[] = [
    { t: "poly", pts: [P(0, 4, -SLAB), P(4, 4, -SLAB), P(4, 4, -SLAB - lift), P(0, 4, -SLAB - lift)], fill: shade(tone, -0.25), stroke: "#EFE8D8" },
    { t: "poly", pts: [P(4, 0, -SLAB), P(4, 4, -SLAB), P(4, 4, -SLAB - lift), P(4, 0, -SLAB - lift)], fill: shade(tone, -0.5), stroke: "#EFE8D8", hatch: shade(tone, -0.7) },
  ];
  return out.concat({ t: "line", pts: [P(0, 4, -SLAB), P(4, 4, -SLAB), P(4, 0, -SLAB)], stroke: accent, sw: 1.2, op: 0.7 });
}

/** A room drawn at room-local coordinates (top vertex of the floor at 0,0). */
export const RoomGraphic = memo(function RoomGraphic({ spec, imageUrl, lift = 0, seed, accent = "#F4B860" }: Props) {
  const shapes = useMemo(() => {
    if (imageUrl || !spec) return towerShapes(lift, accent);
    return drawRoom(spec, { lift, seed });
  }, [spec, imageUrl, lift, seed, accent]);
  const s = hashStr(seed) % 100000 || 1;

  if (imageUrl) {
    const scale = 0.25;
    const hs = TEMPLATE.mainframePngHotspot;
    return (
      <g className="room-art">
        <Sketch shapes={shapes} seed={s} />
        <image href={imageUrl} x={-TEMPLATE.floor.top[0] * scale} y={-TEMPLATE.floor.top[1] * scale} width={1024 * scale} height={1024 * scale} />
        <g className="mainframe">
          <rect
            className="mf-hotspot"
            x={(hs.x - 512) * scale}
            y={(hs.y - 448) * scale}
            width={hs.width * scale}
            height={hs.height * scale}
            rx={2}
          />
        </g>
      </g>
    );
  }
  return (
    <g className="room-art">
      <Sketch shapes={shapes} seed={s} />
    </g>
  );
});

/** Rough silhouette used for pointer hit-testing on the map. */
export const HIT_POLY = [P(0, 4, -SLAB), P(0, 4, 72), P(0, 0, 72), P(4, 0, 72), P(4, 0, -SLAB), P(4, 4, -SLAB)]
  .map((p) => p.join(","))
  .join(" ");
