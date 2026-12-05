import rough from "roughjs";
import type { Options } from "roughjs/bin/core";
import type { ReactNode } from "react";
import type { Shape } from "@/lib/art/room";

const gen = rough.generator();

type Node = { cls: string; origin?: [number, number]; kids: (Shape | Node)[] };

function tree(shapes: Shape[]): Node {
  const root: Node = { cls: "", kids: [] };
  const stack = [root];
  for (const s of shapes) {
    const top = stack[stack.length - 1];
    if (s.t === "open") {
      const n: Node = { cls: s.cls, origin: s.origin, kids: [] };
      top.kids.push(n);
      stack.push(n);
    } else if (s.t === "close") {
      if (stack.length > 1) stack.pop();
    } else top.kids.push(s);
  }
  return root;
}

function roughPaths(d: ReturnType<typeof gen.polygon>, key: string, cls?: string, op?: number): ReactNode[] {
  return gen.toPaths(d).map((p, i) => (
    <path
      key={`${key}-${i}`}
      d={p.d}
      fill={p.fill ?? "none"}
      stroke={p.stroke === "none" ? undefined : p.stroke}
      strokeWidth={p.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls}
      opacity={op}
    />
  ));
}

function renderShape(s: Shape, key: string, seed: number, roughness: number): ReactNode {
  const base: Options = { seed, roughness, bowing: 0.7, preserveVertices: false, disableMultiStroke: false };
  switch (s.t) {
    case "poly": {
      const r = s.rough ?? roughness;
      if (r === 0 || s.stroke === "none") {
        const d = "M" + s.pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L") + "Z";
        return (
          <path
            key={key}
            d={d}
            fill={s.fill ?? "none"}
            stroke={s.stroke === "none" ? undefined : s.stroke}
            strokeWidth={s.sw ?? 1.2}
            className={s.cls}
            opacity={s.op}
            strokeLinejoin="round"
          />
        );
      }
      const out: ReactNode[] = [];
      if (s.fill) {
        // flat fill first (no stroke), so the chalk line sits on top
        const d = "M" + s.pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L") + "Z";
        out.push(<path key={`${key}-f`} d={d} fill={s.fill} className={s.cls} opacity={s.op} />);
      }
      if (s.hatch)
        out.push(
          ...roughPaths(
            gen.polygon(s.pts, { ...base, roughness: r, stroke: "none", fill: s.hatch, fillStyle: "hachure", hachureGap: 3.6, fillWeight: 0.55, hachureAngle: -41 }),
            `${key}-h`,
            s.cls,
            s.op,
          ),
        );
      out.push(...roughPaths(gen.polygon(s.pts, { ...base, roughness: r, stroke: s.stroke ?? "#EFE8D8", strokeWidth: s.sw ?? 1.2 }), `${key}-s`, s.cls, s.op));
      return out;
    }
    case "line": {
      const r = s.rough ?? roughness;
      if (r === 0 || s.dash) {
        return (
          <polyline
            key={key}
            points={s.pts.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke={s.stroke}
            strokeWidth={s.sw ?? 1.2}
            strokeDasharray={s.dash}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={s.cls}
            opacity={s.op}
          />
        );
      }
      return roughPaths(gen.linearPath(s.pts, { ...base, roughness: r, stroke: s.stroke, strokeWidth: s.sw ?? 1.2 }), key, s.cls, s.op);
    }
    case "ellipse": {
      const r = s.rough ?? roughness;
      if (r === 0 || (s.rx < 2.5 && s.ry < 2.5)) {
        return (
          <ellipse
            key={key}
            cx={s.cx}
            cy={s.cy}
            rx={s.rx}
            ry={s.ry}
            fill={s.fill ?? "none"}
            stroke={s.stroke}
            strokeWidth={s.sw ?? 1}
            className={s.cls}
            opacity={s.op}
          />
        );
      }
      const out: ReactNode[] = [];
      if (s.fill) out.push(<ellipse key={`${key}-f`} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={s.fill} className={s.cls} opacity={s.op} />);
      if (s.stroke)
        out.push(...roughPaths(gen.ellipse(s.cx, s.cy, s.rx * 2, s.ry * 2, { ...base, roughness: r * 0.6, stroke: s.stroke, strokeWidth: s.sw ?? 1.1 }), `${key}-s`, s.cls, s.op));
      return out;
    }
    case "text": {
      const tr = s.m ? `matrix(${s.m.join(",")},${s.x},${s.y})` : `translate(${s.x},${s.y})`;
      return (
        <text
          key={key}
          transform={tr}
          fontSize={s.size}
          fill={s.fill}
          fontWeight={s.weight ?? 600}
          textAnchor={s.anchor ?? "start"}
          className={"sk-text " + (s.cls ?? "")}
          opacity={s.op}
        >
          {s.text}
        </text>
      );
    }
    case "glow":
      return (
        <ellipse
          key={key}
          cx={s.cx}
          cy={s.cy}
          rx={s.rx}
          ry={s.ry}
          fill={s.color}
          opacity={s.op ?? 0.3}
          filter="url(#vt-soft)"
          className={"glow " + (s.cls ?? "")}
        />
      );
    default:
      return null;
  }
}

function renderNode(n: Node, path: string, seed: { v: number }, roughness: number): ReactNode[] {
  return n.kids.map((k, i) => {
    const key = `${path}.${i}`;
    if ("kids" in k) {
      const style = k.origin ? { transformOrigin: `${k.origin[0]}px ${k.origin[1]}px` } : undefined;
      return (
        <g key={key} className={k.cls} style={style}>
          {renderNode(k, key, seed, roughness)}
        </g>
      );
    }
    seed.v = (seed.v * 1103515245 + 12345) % 2147483647 || 7;
    return renderShape(k, key, seed.v, roughness);
  });
}

/** Renders a shape list with hand-drawn chalk strokes. Deterministic for a given seed. */
export function Sketch({ shapes, seed = 1, roughness = 0.75 }: { shapes: Shape[]; seed?: number; roughness?: number }) {
  return <>{renderNode(tree(shapes), "s", { v: seed }, roughness)}</>;
}

/** Shared SVG defs used by sketches (soft glow blur). Render once per <svg>. */
export function SketchDefs() {
  return (
    <defs>
      <filter id="vt-soft" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="7" />
      </filter>
      <filter id="vt-neon" x="-30%" y="-80%" width="160%" height="260%">
        <feGaussianBlur stdDeviation="2.2" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
}
