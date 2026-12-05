import * as THREE from "three";

/** island windows: warm by day, brightly lit at night (the day cycle drives the glow) */
export const windowMat = new THREE.MeshStandardMaterial({ color: "#FFE7A8", emissive: "#FFC861", emissiveIntensity: 0.9 });
