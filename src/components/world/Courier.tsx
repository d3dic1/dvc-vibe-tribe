"use client";
import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { CELL, towerHeight } from "./layout";

/**
 * Courier quests in the world: a parcel tied with ribbon floats over every island whose owner has
 * asked the tribe for an introduction, with a gold mark above it. Click it to pick the ask up.
 */

export type WorldQuest = { id: string; roomId: string; ask: string };

const paper = new THREE.MeshStandardMaterial({ color: "#E2B07C", roughness: 0.9 });
const ribbon = new THREE.MeshStandardMaterial({ color: "#E0567A", roughness: 0.6 });
const mark = new THREE.MeshBasicMaterial({ color: "#FFC24B", toneMapped: false });

export function Parcel({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh material={paper} castShadow>
        <boxGeometry args={[0.32, 0.24, 0.28]} />
      </mesh>
      <mesh material={ribbon}>
        <boxGeometry args={[0.335, 0.245, 0.06]} />
      </mesh>
      <mesh material={ribbon}>
        <boxGeometry args={[0.06, 0.245, 0.29]} />
      </mesh>
      {/* the bow */}
      <mesh material={ribbon} position={[0.05, 0.14, 0]} rotation-z={-0.6} scale={[0.07, 0.035, 0.035]}>
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
      <mesh material={ribbon} position={[-0.05, 0.14, 0]} rotation-z={0.6} scale={[0.07, 0.035, 0.035]}>
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
    </group>
  );
}

function QuestParcel({ room, onPick }: { room: PublicRoom; onPick: (roomId: string) => void }) {
  const g = useRef<THREE.Group>(null);
  const phase = useMemo(() => (room.gx * 7 + room.gy * 3) % 6, [room.gx, room.gy]);
  useFrame(({ clock }) => {
    if (!g.current) return;
    const t = clock.elapsedTime + phase;
    g.current.position.y = towerHeight(room.net) + 2.35 + Math.sin(t * 1.6) * 0.12;
    g.current.rotation.y = t * 0.6;
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return;
    e.stopPropagation();
    onPick(room.id);
  };
  return (
    <group position={[room.gx * CELL - 1.1, 0, room.gy * CELL + 1.1]}>
      <group ref={g} onClick={click} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
        <Parcel scale={1.5} />
        {/* the mark: a gold exclamation, always upright */}
        <mesh material={mark} position={[0, 0.62, 0]}>
          <boxGeometry args={[0.08, 0.26, 0.08]} />
        </mesh>
        <mesh material={mark} position={[0, 0.42, 0]}>
          <boxGeometry args={[0.08, 0.08, 0.08]} />
        </mesh>
        {/* a bigger invisible target, easier to click from far away */}
        <mesh visible={false}>
          <sphereGeometry args={[0.6, 8, 6]} />
        </mesh>
      </group>
    </group>
  );
}

export function QuestParcels({ quests, byId, carryingId, onPick }: { quests: WorldQuest[]; byId: Map<string, PublicRoom>; carryingId: string | null; onPick: (roomId: string) => void }) {
  return (
    <>
      {quests.map((q) => {
        const r = byId.get(q.roomId);
        // the one you are carrying is in your arms, not on the island
        if (!r || q.id === carryingId) return null;
        return <QuestParcel key={q.id} room={r} onPick={onPick} />;
      })}
    </>
  );
}
