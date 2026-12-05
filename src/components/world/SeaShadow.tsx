"use client";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CELL, HALF, Walkable } from "./layout";
import { atmo } from "./fx";
import { SUN_DIR, seaMat } from "./Sky";

/**
 * The islands cast soft shadows on the cloud sea, so they read as floating high above it, and the
 * cloud whale shows as a dark shape moving under the clouds before it surfaces. Done inside the sea's
 * own shader from a small top-down map of the island footprints: no extra shadow pass.
 */

const MAP = 256;

/** the whale writes here each frame; strength 0 hides its shadow */
export const whaleShade = { x: 0, z: 0, dx: 1, dz: 0, k: 0 };

const uniforms = {
  shadeMap: { value: null as THREE.Texture | null },
  shadeCenter: { value: new THREE.Vector2() },
  shadeSize: { value: 100 },
  shadeOffset: { value: new THREE.Vector2() },
  shadeK: { value: 0.5 },
  shadeTint: { value: new THREE.Color("#B9A8E0") },
  whalePos: { value: new THREE.Vector2() },
  whaleDir: { value: new THREE.Vector2(1, 0) },
  whaleK: { value: 0 },
  seaTime: { value: 0 },
  auroraK: { value: 0 },
};

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  seaMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSeaW;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 seaW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          seaW = instanceMatrix * seaW;
        #endif
        vSeaW = (modelMatrix * seaW).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vSeaW;
        uniform sampler2D shadeMap; uniform vec2 shadeCenter; uniform float shadeSize; uniform vec2 shadeOffset;
        uniform float shadeK; uniform vec3 shadeTint; uniform vec2 whalePos; uniform vec2 whaleDir; uniform float whaleK;
        uniform float seaTime; uniform float auroraK;`,
      )
      .replace(
        "#include <fog_fragment>",
        `{
          vec2 suv = (vSeaW.xz - shadeOffset - shadeCenter) / shadeSize + 0.5;
          float inside = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
          float sh = texture2D(shadeMap, suv).r * inside * shadeK;
          vec2 d = vSeaW.xz - whalePos;
          vec2 e = vec2(dot(d, whaleDir) / 11.0, dot(d, vec2(-whaleDir.y, whaleDir.x)) / 3.6);
          sh = max(sh, (1.0 - smoothstep(0.35, 1.0, length(e))) * whaleK);
          gl_FragColor.rgb *= mix(vec3(1.0), shadeTint, sh);
          // the aurora, seen from above as its light rolling across the cloud tops at night
          if (auroraK > 0.001) {
            vec2 q = vSeaW.xz * 0.018;
            float w1 = sin(q.x * 2.0 + q.y * 1.3 + seaTime * 0.12 + sin(q.y * 3.1 - seaTime * 0.07) * 1.5);
            float w2 = sin(-q.x * 1.4 + q.y * 2.2 - seaTime * 0.09 + 2.0 + sin(q.x * 2.3 + seaTime * 0.05));
            float band = smoothstep(0.5, 1.0, w1) * 0.65 + smoothstep(0.65, 1.0, w2) * 0.45;
            vec3 ac = mix(vec3(0.25, 0.95, 0.65), vec3(0.72, 0.42, 1.0), 0.5 + 0.5 * sin(q.x * 1.7 - q.y + seaTime * 0.05));
            gl_FragColor.rgb += ac * band * auroraK * (1.0 - sh);
          }
        }
        #include <fog_fragment>`,
      );
  };
  seaMat.needsUpdate = true;
}

export function SeaShadows({ walk }: { walk: Walkable }) {
  const tex = useMemo(() => {
    const b = walk.bounds();
    const size = b.r * 2 + 24;
    const c = document.createElement("canvas");
    c.width = c.height = MAP;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, MAP, MAP);
    const px = MAP / size;
    // soft enough to look like light scattered through cloud, not a hard cast shadow
    g.filter = `blur(${Math.round(2.2 * px)}px)`;
    g.fillStyle = "#fff";
    for (const cell of walk.cells.values()) {
      const x = (cell.gx * CELL - b.cx) * px + MAP / 2;
      const y = (cell.gy * CELL - b.cz) * px + MAP / 2;
      const w = (HALF * 2 + 0.6) * px;
      g.beginPath();
      g.roundRect(x - w / 2, y - w / 2, w, w, w * 0.3);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    // rows run along +z, as drawn
    t.flipY = false;
    uniforms.shadeCenter.value.set(b.cx, b.cz);
    uniforms.shadeSize.value = size;
    return t;
  }, [walk]);

  useEffect(() => {
    install();
    // the sun shines down along SUN_DIR (lifted, as the scene's light is): shadows fall the other way
    const d = SUN_DIR.clone().multiplyScalar(60).add(new THREE.Vector3(0, 30, 0)).normalize();
    const drop = 13;
    uniforms.shadeOffset.value.set((-d.x / d.y) * drop, (-d.z / d.y) * drop);
    uniforms.shadeMap.value = tex;
    return () => void tex.dispose();
  }, [tex]);

  useFrame(({ clock }) => {
    uniforms.shadeK.value = 0.62 * (1 - atmo.night * 0.65) * (1 - atmo.rain * 0.55);
    uniforms.whalePos.value.set(whaleShade.x, whaleShade.z);
    uniforms.whaleDir.value.set(whaleShade.dx, whaleShade.dz).normalize();
    uniforms.whaleK.value = whaleShade.k;
    uniforms.seaTime.value = clock.elapsedTime;
    uniforms.auroraK.value = 0.2 * THREE.MathUtils.smoothstep(atmo.night, 0.55, 0.95) * (1 - atmo.rain);
  });
  return null;
}
