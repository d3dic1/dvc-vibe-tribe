"use client";
import { forwardRef, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { avatarUrl } from "./models";

export type Anim = "idle" | "walk" | "sprint" | "sit" | "emote-yes" | "emote-no" | "interact-right" | "interact-left" | "jump" | "carry";
export const CHAR_HEIGHT = 0.95;

/** our animation names, mapped to the clips in the Quaternius character pack */
const CLIPS: Record<Anim, string> = {
  idle: "Idle",
  walk: "Walk",
  sprint: "Run",
  sit: "SitDown",
  "emote-yes": "Victory",
  "emote-no": "Defeat",
  "interact-right": "PickUp",
  "interact-left": "Victory",
  jump: "Jump",
  carry: "Walk_Carry",
};
const ONCE = new Set<Anim>(["sit", "emote-yes", "emote-no", "interact-right", "interact-left", "jump"]);

/** the pack draws every character with a black silhouette skin; we give each one a real tone */
const SKIN_TONES = ["#F5CFAE", "#E3AC84", "#C98B5E", "#9A6440", "#6E4529", "#FFE0C4"];
const EYES = "#2D2346";
function skinFor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SKIN_TONES[h % SKIN_TONES.length];
}

/**
 * A character with its own animation mixer. `anim` is read every frame
 * from a ref so the parent can switch idle/walk/sprint without re-rendering React.
 */
export const Avatar = forwardRef<THREE.Group, { name: string; animRef: React.RefObject<Anim>; speedRef?: React.RefObject<number> }>(function Avatar({ name, animRef, speedRef }, ref) {
  const gltf = useGLTF(avatarUrl(name));
  const { root, mixer, actions } = useMemo(() => {
    const root = cloneSkinned(gltf.scene) as THREE.Group;
    const skin = new THREE.Color(skinFor(name));
    root.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      // clones share materials: copy them so tinting one character never tints another
      const tint = (mat: THREE.Material) => {
        const c = mat.clone() as THREE.MeshStandardMaterial;
        if (c.name === "Skin") c.color.copy(skin);
        if (c.name === "Face") c.color.set(EYES);
        c.roughness = Math.max(c.roughness ?? 0.8, 0.75);
        c.metalness = 0;
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
    });
    const box = new THREE.Box3().setFromObject(root);
    root.scale.setScalar(CHAR_HEIGHT / Math.max(0.1, box.max.y - box.min.y));
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
    return { root, mixer, actions };
  }, [gltf, name]);
  const current = useRef<string | null>(null);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);
  useFrame((_, dt) => {
    const want = animRef.current ?? "idle";
    if (want !== current.current) {
      const next = actions.get(CLIPS[want] ?? "Idle") ?? actions.get("Idle");
      const prev = current.current ? actions.get(CLIPS[current.current as Anim]) : null;
      if (next && next !== prev) {
        next.reset().setEffectiveWeight(1).fadeIn(0.18).play();
        if (ONCE.has(want)) {
          next.setLoop(THREE.LoopOnce, 1);
          next.clampWhenFinished = true;
        } else next.setLoop(THREE.LoopRepeat, Infinity);
      }
      if (prev !== next) prev?.fadeOut(0.18);
      current.current = want;
    }
    const a = current.current ? actions.get(CLIPS[current.current as Anim]) : null;
    if (a && speedRef?.current) a.timeScale = speedRef.current;
    mixer.update(Math.min(dt, 0.1));
  });
  return (
    <group ref={ref}>
      <primitive object={root} />
    </group>
  );
});
