/**
 * A flat isometric island: a grass diamond on rock slabs, one slab per tier, with the owner's colour
 * on the rim. Plain SVG, so it draws the same in the page and in generated share images.
 */
export function IslandArt({ accent, tiers = 1, width = 360 }: { accent: string; tiers?: number; width?: number }) {
  const t = Math.max(1, Math.min(4, tiers));
  const slab = 34;
  const h = 200 + t * slab + 40;
  // diamond corners: top, right, bottom, left
  const top = [180, 20],
    right = [340, 100],
    bottom = [180, 180],
    left = [20, 100];
  const pts = (a: number[][]) => a.map((p) => p.join(",")).join(" ");
  return (
    <svg width={width} height={(width / 360) * h} viewBox={`0 0 360 ${h}`} xmlns="http://www.w3.org/2000/svg">
      {/* rock: left and right faces, darker underneath */}
      <polygon points={pts([left, bottom, [bottom[0], bottom[1] + t * slab], [left[0], left[1] + t * slab]])} fill="#C9A7BF" />
      <polygon points={pts([bottom, right, [right[0], right[1] + t * slab], [bottom[0], bottom[1] + t * slab]])} fill="#A9849F" />
      {Array.from({ length: t - 1 }, (_, i) => (
        <polyline key={i} points={pts([[left[0], left[1] + (i + 1) * slab], [bottom[0], bottom[1] + (i + 1) * slab], [right[0], right[1] + (i + 1) * slab]])} fill="none" stroke="#8C6A86" strokeWidth={3} />
      ))}
      {/* the rock tapers to a point below */}
      <polygon points={pts([[left[0], left[1] + t * slab], [bottom[0], bottom[1] + t * slab], [right[0], right[1] + t * slab], [180, bottom[1] + t * slab + 40]])} fill="#8C6A86" />
      {/* grass top with the accent rim */}
      <polygon points={pts([top, right, bottom, left])} fill="#BFE5A6" stroke={accent} strokeWidth={10} strokeLinejoin="round" />
      {/* a little mainframe and a tree */}
      <polygon points="232,84 262,99 262,59 232,44" fill="#3D3360" />
      <polygon points="236,80 258,91 258,63 236,52" fill={accent} opacity={0.9} />
      <ellipse cx={120} cy={92} rx={22} ry={12} fill="#7FBF6A" />
      <rect x={116} y={64} width={8} height={28} fill="#8A5A3C" />
      <circle cx={120} cy={58} r={20} fill="#6DAE5B" />
    </svg>
  );
}
