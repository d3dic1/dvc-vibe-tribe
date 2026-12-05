"use client";
import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo } from "./fx";
import { glowTexture } from "./Atmosphere";
import { HALF } from "./layout";

/**
 * A spring breaks out of the island's earth and pours down into the cloud sea. One ribbon, arcing
 * out from the cliff and widening as it falls, with streaks of foam scrolling down it and mist where
 * it meets the clouds. Lit by the sky: pale blue by day, moonlit at night.
 */

export type FallSide = "s" | "e";

const vert = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */ `
#include <fog_pars_fragment>
uniform float time;
uniform float len;
uniform float night;
uniform float seed;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float d = vUv.y;              // distance fallen, in world units
  float k = d / len;            // 0 at the lip, 1 at the sea
  // water speeds up as it falls, so the foam streaks stretch
  float flow = d * 0.55 - time * (1.6 + k * 1.4);
  float s1 = noise(vec2(vUv.x * 9.0 + seed, flow));
  float s2 = noise(vec2(vUv.x * 23.0 - seed, flow * 1.7 + 4.0));
  float foam = smoothstep(0.5, 0.95, s1 * 0.6 + s2 * 0.5);
  float body = 0.72 + 0.28 * s1;
  // soft sides, frayed more lower down
  float side = smoothstep(0.0, 0.14 + k * 0.2, vUv.x) * smoothstep(0.0, 0.14 + k * 0.2, 1.0 - vUv.x);
  float a = (body + foam * 0.45) * side;
  a *= smoothstep(0.0, 0.25, d) * (1.0 - smoothstep(0.45, 1.0, k));
  vec3 day = mix(vec3(0.38, 0.66, 0.98), vec3(0.94, 0.98, 1.0), foam);
  vec3 moon = mix(vec3(0.36, 0.46, 0.85), vec3(0.78, 0.86, 1.0), foam);
  gl_FragColor = vec4(mix(day, moon, night), min(1.0, a));
  #include <fog_fragment>
}`;

const SEG = 30;

function ribbon(len: number, width: number) {
  const g = new THREE.PlaneGeometry(1, 1, 1, SEG);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.5 - pos.getY(i); // 0 top .. 1 bottom
    const t = s * s; // rows bunch up near the lip, where the arc is
    const d = t * len;
    const x = pos.getX(i) * width * (1 + t * 2.2);
    // shoots out of the cliff, then drops nearly straight
    const z = 0.04 + 0.85 * (1 - Math.exp(-d / 1.1)) + d * 0.04;
    pos.setXYZ(i, x, -d, z);
    uv.setXY(i, pos.getX(i) / (width * (1 + t * 2.2)) + 0.5, d);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}

export function Waterfall({ side, length, seed, offset }: { side: FallSide; length: number; seed: number; offset: number }) {
  const geo = useMemo(() => ribbon(length, 0.55), [length]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, len: { value: length }, night: { value: 0 }, seed: { value: seed * 10 } }]),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
      }),
    [length, seed],
  );
  const mist = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: "#FFFFFF", transparent: true, depthWrite: false, opacity: 0.4 }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    mat.uniforms.time.value = t;
    mat.uniforms.night.value = atmo.night;
    mist.opacity = 0.32 + Math.sin(t * 0.9 + seed) * 0.06 - atmo.night * 0.15;
  });
  const bottom = 0.04 + 0.85 + length * 0.04;
  return (
    // south edge faces +z; the east edge is the same fall turned a quarter
    <group rotation-y={side === "e" ? Math.PI / 2 : 0}>
      <group position={[offset, -0.55, HALF - 0.04]}>
        <mesh geometry={geo} material={mat} renderOrder={3} />
        {/* where it breaks out of the rock */}
        <sprite material={mist} position={[0, 0.05, 0.45]} scale={0.9} />
        {/* spray as it meets the cloud sea */}
        {[-0.9, 0.4, 1.3].map((x, i) => (
          <sprite key={i} material={mist} position={[x * 0.9, -length * 0.62 + i * 0.6, bottom + 0.3]} scale={3.4 - i * 0.5} />
        ))}
      </group>
    </group>
  );
}
