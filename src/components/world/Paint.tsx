"use client";
import { forwardRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Effect, EffectAttribute, BlendFunction } from "postprocessing";
import * as THREE from "three";

/**
 * The world's signature look, in one screen pass:
 * - ink: a plum line wherever depth jumps (silhouettes) or bends (creases), matching the
 *   sticker outlines of the interface, fading out with distance so the cloud sea stays soft;
 * - paint: shadows lean lavender and highlights lean peach, like a storybook, instead of grey.
 */
const frag = /* glsl */ `
uniform vec3 ink;
uniform float inkStrength;
uniform float fadeNear;
uniform float fadeFar;
uniform vec3 shade;
uniform vec3 light;
uniform float grade;
uniform mat4 invProj;
uniform mat4 camWorld;

float linZ(const in vec2 p) { return -getViewZ(readDepth(p)); }

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec3 col = inputColor.rgb;
  float z = -getViewZ(depth);
  vec2 t = texelSize * 1.2;
  float zl = linZ(uv - vec2(t.x, 0.0));
  float zr = linZ(uv + vec2(t.x, 0.0));
  float zd = linZ(uv - vec2(0.0, t.y));
  float zu = linZ(uv + vec2(0.0, t.y));
  float nearest = min(min(zl, zr), min(zd, zu));
  // silhouettes: drawn on the far side, where a neighbour is much nearer
  float sil = smoothstep(0.04, 0.09, (z - nearest) / z);
  // creases: where the surface bends (second derivative of depth)
  float lap = abs(zl + zr + zd + zu - 4.0 * z) / z;
  float crease = smoothstep(0.014, 0.034, lap) * 0.55;
  float edge = max(sil, crease);
  float fade = 1.0 - smoothstep(fadeNear, fadeFar, min(z, nearest));
  // only the islands get ink: rebuild this pixel's height and leave the cloud sea below soft
  vec4 vp = invProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  float wy = (camWorld * vec4(vp.xyz / vp.w, 1.0)).y;
  fade *= smoothstep(-11.0, -8.0, wy);

  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 graded = col * mix(shade, vec3(1.0), smoothstep(0.02, 0.42, lum));
  graded = mix(graded, graded * light, smoothstep(0.45, 1.1, lum));
  col = mix(col, graded, grade);
  col = mix(col, ink, edge * fade * inkStrength);
  outputColor = vec4(col, inputColor.a);
}
`;

class PaintEffect extends Effect {
  constructor() {
    super("PaintEffect", frag, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ["ink", new THREE.Uniform(new THREE.Color("#2D2346"))],
        ["inkStrength", new THREE.Uniform(0.72)],
        ["fadeNear", new THREE.Uniform(40)],
        ["fadeFar", new THREE.Uniform(80)],
        ["shade", new THREE.Uniform(new THREE.Vector3(0.84, 0.8, 1.0))],
        ["light", new THREE.Uniform(new THREE.Vector3(1.05, 1.0, 0.93))],
        ["grade", new THREE.Uniform(1)],
        ["invProj", new THREE.Uniform(new THREE.Matrix4())],
        ["camWorld", new THREE.Uniform(new THREE.Matrix4())],
      ]),
    });
  }
}

/** `distRef` is the camera's distance to what it looks at, so the ink fades just past the islands */
export const Paint = forwardRef<PaintEffect, { distRef: React.RefObject<number>; ink?: number }>(function Paint({ distRef, ink = 0.72 }, ref) {
  const effect = useMemo(() => new PaintEffect(), []);
  useFrame(({ camera }) => {
    effect.uniforms.get("invProj")!.value.copy(camera.projectionMatrixInverse);
    effect.uniforms.get("camWorld")!.value.copy(camera.matrixWorld);
    const d = distRef.current ?? 40;
    effect.uniforms.get("fadeNear")!.value = d * 1.15 + 6;
    effect.uniforms.get("fadeFar")!.value = d * 1.7 + 14;
    effect.uniforms.get("inkStrength")!.value = ink;
  });
  return <primitive ref={ref} object={effect} dispose={null} />;
});
