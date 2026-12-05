"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { rng } from "./layout";
import { windAt } from "./fx";

/** Sunrise over a sea of clouds: gradient dome, low sun, puffy cloud floor, drifting clouds and a few birds. */

const SKY_V = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_F = `
varying vec3 vDir;
uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; uniform vec3 sunCol; uniform float disc;
void main(){
  float h = vDir.y;
  vec3 c = mix(low, mid, smoothstep(-0.08, 0.16, h));
  c = mix(c, top, smoothstep(0.12, 0.65, h));
  float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
  c += sunCol * pow(s, 9.0) * 0.55 + sunCol * pow(s, 400.0) * 1.4 + sunCol * smoothstep(0.9993, 0.9996, s) * disc;
  gl_FragColor = vec4(c, 1.0);
}`;

/** where the sunrise glows in the sky (ahead of the camera, low on the horizon) */
export const SKY_SUN = new THREE.Vector3(-0.78, 0.16, -0.6).normalize();
/** where the light comes from: upper left of the view, so the faces you look at are lit */
export const SUN_DIR = new THREE.Vector3(0.3, 0.82, 0.62).normalize();
export const FOG = "#F6D6D9";

/** shared so the day cycle can recolour the sky, clouds and sea every frame */
export const skyMat = new THREE.ShaderMaterial({
        vertexShader: SKY_V,
        fragmentShader: SKY_F,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color("#8FA5E8") },
          mid: { value: new THREE.Color("#F9C7C1") },
          low: { value: new THREE.Color(FOG) },
          sunDir: { value: SKY_SUN.clone() },
          sunCol: { value: new THREE.Color("#FFE2A8") },
          disc: { value: 0 },
        },
      });

export function Sky() {
  const mat = skyMat;
  const dome = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => dome.current?.position.copy(camera.position));
  return (
    <mesh ref={dome} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[450, 32, 16]} />
    </mesh>
  );
}

const puffGeo = new THREE.IcosahedronGeometry(1, 3);
export const seaMat = new THREE.MeshLambertMaterial({ color: "#FFFFFF", emissive: "#FFD9E2", emissiveIntensity: 0.55 });
export const seaFloorMat = new THREE.MeshBasicMaterial({ color: "#FBE3E6" });
export const driftMat = new THREE.MeshLambertMaterial({ color: "#FFFFFF", emissive: "#FFE3EA", emissiveIntensity: 0.6, transparent: true, opacity: 0.9 });

/** the cloud floor the islands float over */
export function CloudSea() {
  const mesh = useMemo(() => {
    const r = rng(7);
    const count = 420;
    const m = new THREE.InstancedMesh(puffGeo, seaMat, count);
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = r() * Math.PI * 2;
      const rad = 4 + Math.pow(r(), 0.8) * 160;
      const s = 3 + r() * 7 * (0.6 + rad / 150);
      o.position.set(3 + Math.cos(ang) * rad, -21 - r() * 4 + s * 0.15, 3 + Math.sin(ang) * rad);
      o.scale.set(s * (1.2 + r() * 0.6), s * (0.45 + r() * 0.25), s * (1 + r() * 0.5));
      o.rotation.y = r() * 6;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      const tint = new THREE.Color("#FFFFFF").lerp(new THREE.Color(r() > 0.5 ? "#FAD3DD" : "#E3DDF7"), r() * 0.7);
      m.setColorAt(i, tint);
    }
    m.receiveShadow = true;
    return m;
  }, []);
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.0035;
  });
  return (
    <group ref={ref}>
      <primitive object={mesh} />
      <mesh rotation-x={-Math.PI / 2} position-y={-23}>
        <circleGeometry args={[420, 48]} />
        <primitive object={seaFloorMat} attach="material" />
      </mesh>
    </group>
  );
}

/** a few cloud banks that drift under the islands, above the cloud sea */
export function DriftingClouds({ reduce }: { reduce: boolean }) {
  const clouds = useMemo(() => {
    const r = rng(21);
    return Array.from({ length: 14 }, (_, i) => {
      const puffs = Array.from({ length: 4 + Math.floor(r() * 4) }, () => ({
        x: (r() - 0.5) * 4,
        y: r() * 0.8,
        z: (r() - 0.5) * 1.8,
        s: 0.9 + r() * 1.3,
      }));
      // low enough that a bank never passes through an island: rock tips end near y -5
      return { id: i, x: (r() - 0.5) * 110, y: -15 + r() * 4.5, z: (r() - 0.5) * 110, speed: 0.25 + r() * 0.5, puffs, s: 0.8 + r() * 1.2 };
    });
  }, []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (reduce) return;
    clouds.forEach((c, i) => {
      const g = refs.current[i];
      if (!g) return;
      g.position.x += c.speed * dt * (0.6 + windAt(t) * 0.9);
      if (g.position.x > 70) g.position.x = -70;
    });
  });
  const mat = driftMat;
  return (
    <>
      {clouds.map((c, i) => (
        <group key={c.id} ref={(el) => void (refs.current[i] = el)} position={[c.x, c.y, c.z]} scale={c.s}>
          {c.puffs.map((p, j) => (
            <mesh key={j} geometry={puffGeo} material={mat} position={[p.x, p.y, p.z]} scale={[p.s * 1.3, p.s * 0.8, p.s]} />
          ))}
        </group>
      ))}
    </>
  );
}

export const birdMat = new THREE.MeshBasicMaterial({ color: "#5E4C7A", side: THREE.DoubleSide, transparent: true });

/** a flock of gulls circling the archipelago */
export function Birds({ reduce, center }: { reduce: boolean; center: [number, number] }) {
  const birds = useMemo(() => {
    const r = rng(99);
    return Array.from({ length: 9 }, (_, i) => ({ id: i, rad: 18 + r() * 26, h: 9 + r() * 8, speed: 0.08 + r() * 0.06, phase: r() * Math.PI * 2, flap: 5 + r() * 3 }));
  }, []);
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.12, 0, 0, 0.12, 0.7, 0.05, 0], 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = birdMat;
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = reduce ? 0 : clock.elapsedTime;
    birds.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = b.phase + t * b.speed;
      g.position.set(center[0] + Math.cos(a) * b.rad, b.h + Math.sin(t * 0.6 + b.phase) * 0.6, center[1] + Math.sin(a) * b.rad);
      g.rotation.y = -a;
      const f = Math.sin(t * b.flap + b.phase) * 0.6;
      (g.children[0] as THREE.Object3D).rotation.x = f;
      (g.children[1] as THREE.Object3D).rotation.x = -f;
    });
  });
  return (
    <>
      {birds.map((b, i) => (
        <group key={b.id} ref={(el) => void (refs.current[i] = el)} scale={0.9}>
          <mesh geometry={wing} material={mat} rotation-y={Math.PI / 2} />
          <mesh geometry={wing} material={mat} rotation-y={-Math.PI / 2} />
        </group>
      ))}
    </>
  );
}
