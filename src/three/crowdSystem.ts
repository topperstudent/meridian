import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SeatData } from '../utils/bookingLogic';

export interface CrowdSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  seatColorHex?: number;
  nearInteractive?: boolean;
  occupancyBias?: number;
}

export interface CrowdClusterController {
  group: THREE.Group;
  totalVisualSeats: number;
  totalSpectators: number;
  setPresentationMode: (mode: 'crowd' | 'seats') => void;
  dispose: () => void;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedCompactShellGeo: THREE.BufferGeometry | null = null;
let cachedSpectatorGeo: THREE.BufferGeometry | null = null;

function mergePartsNonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (g !== p) p.dispose();
    return g;
  });
  const merged = mergeGeometries(nonIndexed, false);
  nonIndexed.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  merged.userData.__sharedSeatGeo = true;
  return merged;
}

/**
 * Low-poly molded stadium shell seat (seat pan + contoured backrest + riser bracket).
 * ~36 triangles per instance so 6,000+ seats render in a single instanced draw call.
 */
export function createCompactShellSeatGeometry(): THREE.BufferGeometry {
  if (cachedCompactShellGeo) return cachedCompactShellGeo;

  const pan = new THREE.BoxGeometry(0.46, 0.075, 0.38);
  pan.translate(0, 0.24, 0.04);

  const back = new THREE.BoxGeometry(0.45, 0.44, 0.075);
  back.rotateX(-0.14);
  back.translate(0, 0.46, -0.15);

  const bracket = new THREE.BoxGeometry(0.14, 0.22, 0.16);
  bracket.translate(0, 0.11, -0.02);

  cachedCompactShellGeo = mergePartsNonIndexed([pan, back, bracket]);
  return cachedCompactShellGeo;
}

/**
 * Stylized low-poly seated spectator silhouette (lap + tapered torso + shoulders + head).
 * ~48 triangles per instance for smooth 60fps large-stadium crowd rendering.
 */
export function createSpectatorGeometry(): THREE.BufferGeometry {
  if (cachedSpectatorGeo) return cachedSpectatorGeo;

  const lap = new THREE.BoxGeometry(0.34, 0.12, 0.3);
  lap.translate(0, 0.33, 0.08);

  const torso = new THREE.CylinderGeometry(0.19, 0.15, 0.42, 6);
  torso.scale(1.12, 1, 0.72);
  torso.translate(0, 0.56, -0.02);

  const shoulders = new THREE.BoxGeometry(0.42, 0.13, 0.21);
  shoulders.translate(0, 0.72, -0.02);

  const head = new THREE.IcosahedronGeometry(0.115, 0);
  head.translate(0, 0.91, 0.01);

  cachedSpectatorGeo = mergePartsNonIndexed([lap, torso, shoulders, head]);
  return cachedSpectatorGeo;
}

const CROWD_CLOTHING_PALETTE = [
  0xf8fafc, // white tee
  0xe2e8f0, // light gray
  0x1e293b, // charcoal jacket
  0x334155, // slate hoodie
  0x0f172a, // black tee
  0x38bdf8, // sky accent
  0xf59e0b, // amber jersey
  0xfbbf24, // gold scarf
  0xef4444, // red top
  0x10b981, // emerald shirt
  0x6366f1, // indigo jacket
  0xf472b6, // coral accent
];

/**
 * Generates an InstancedMesh pair (shell seats + seated spectators) and exposes instant
 * toggling between 'crowd' (full-capacity live event) and 'seats' (interactive picker clarity).
 */
export function buildCrowdCluster(options: {
  slots: CrowdSlot[];
  interactiveSeats: SeatData[];
  baseSeatColor?: number;
  altSeatColor?: number;
  teamColors?: [number, number];
  occupancy?: number;
  seed?: number;
  hideOverlappingInteractiveSeats?: boolean;
}): CrowdClusterController {
  const {
    slots,
    interactiveSeats,
    baseSeatColor = 0x1e3a5f,
    altSeatColor = 0x284b7a,
    teamColors = [0x0284c7, 0xdc2626],
    occupancy = 0.85,
    seed = 202612,
    hideOverlappingInteractiveSeats = true,
  } = options;

  const group = new THREE.Group();
  const rng = createMulberry32(seed);

  // Filter out shell seats that directly collide with interactive clickable seats
  const filteredSlots: CrowdSlot[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    let overlapsInteractive = false;
    let nearInteractive = Boolean(slot.nearInteractive);

    for (let j = 0; j < interactiveSeats.length; j++) {
      const s = interactiveSeats[j];
      const dx = slot.x - s.x;
      const dz = slot.z - s.z;
      const dy = Math.abs(slot.y - s.baseY);
      const distSq = dx * dx + dz * dz;
      if (dy < 0.55 && distSq < 0.42) {
        overlapsInteractive = true;
        break;
      }
      if (dy < 0.8 && distSq < 1.95) {
        nearInteractive = true;
      }
    }

    if (hideOverlappingInteractiveSeats && overlapsInteractive) {
      continue;
    }
    filteredSlots.push({ ...slot, nearInteractive });
  }

  const shellGeo = createCompactShellSeatGeometry();
  const specGeo = createSpectatorGeometry();

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.16,
  });

  const specMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.05,
  });

  const shellCount = Math.max(1, filteredSlots.length);
  const shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, shellCount);
  shellMesh.raycast = () => {};
  shellMesh.frustumCulled = false;

  const spectatorEntries: Array<{
    slot: CrowdSlot;
    pos: THREE.Vector3;
    yaw: number;
    scale: THREE.Vector3;
    color: THREE.Color;
    keepInSeatMode: boolean;
  }> = [];

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const baseColorObj = new THREE.Color(baseSeatColor);
  const altColorObj = new THREE.Color(altSeatColor);

  for (let i = 0; i < filteredSlots.length; i++) {
    const slot = filteredSlots[i];
    dummy.position.set(slot.x, slot.y, slot.z);
    dummy.rotation.set(0, slot.yaw + (rng() - 0.5) * 0.04, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shellMesh.setMatrixAt(i, dummy.matrix);

    if (slot.seatColorHex !== undefined) {
      tmpColor.setHex(slot.seatColorHex);
    } else {
      tmpColor.copy(i % 7 === 0 ? altColorObj : baseColorObj);
    }
    const shade = 0.88 + rng() * 0.22;
    tmpColor.multiplyScalar(shade);
    shellMesh.setColorAt(i, tmpColor);

    const effectiveOcc = THREE.MathUtils.clamp(
      occupancy + (slot.occupancyBias ?? 0),
      0.1,
      0.97
    );
    if (rng() < effectiveOcc) {
      const clothColor = new THREE.Color();
      const roll = rng();
      if (roll < 0.24) {
        clothColor.setHex(teamColors[0]);
      } else if (roll < 0.44) {
        clothColor.setHex(teamColors[1]);
      } else {
        const pal =
          CROWD_CLOTHING_PALETTE[Math.floor(rng() * CROWD_CLOTHING_PALETTE.length)];
        clothColor.setHex(pal);
      }
      clothColor.multiplyScalar(0.84 + rng() * 0.28);

      const hScale = 0.88 + rng() * 0.22;
      const wScale = 0.88 + rng() * 0.22;
      spectatorEntries.push({
        slot,
        pos: new THREE.Vector3(
          slot.x + (rng() - 0.5) * 0.04,
          slot.y,
          slot.z + (rng() - 0.5) * 0.04
        ),
        yaw: slot.yaw + (rng() - 0.5) * 0.26,
        scale: new THREE.Vector3(wScale, hScale, wScale),
        color: clothColor,
        keepInSeatMode: !slot.nearInteractive && rng() < 0.72,
      });
    }
  }

  if (filteredSlots.length === 0) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    shellMesh.setMatrixAt(0, dummy.matrix);
    shellMesh.setColorAt(0, baseColorObj);
  }
  shellMesh.instanceMatrix.needsUpdate = true;
  if (shellMesh.instanceColor) shellMesh.instanceColor.needsUpdate = true;
  shellMesh.computeBoundingSphere();
  group.add(shellMesh);

  const specCount = Math.max(1, spectatorEntries.length);
  const specMesh = new THREE.InstancedMesh(specGeo, specMat, specCount);
  specMesh.raycast = () => {};
  specMesh.frustumCulled = false;

  const applySpectatorMatrices = (mode: 'crowd' | 'seats') => {
    if (spectatorEntries.length === 0) {
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      specMesh.setMatrixAt(0, dummy.matrix);
      specMesh.setColorAt(0, tmpColor.setHex(0xffffff));
      specMesh.instanceMatrix.needsUpdate = true;
      return;
    }

    for (let i = 0; i < spectatorEntries.length; i++) {
      const entry = spectatorEntries[i];
      dummy.position.copy(entry.pos);
      dummy.rotation.set(0, entry.yaw, 0);
      if (mode === 'seats' && !entry.keepInSeatMode) {
        dummy.scale.set(0, 0, 0);
      } else {
        dummy.scale.copy(entry.scale);
      }
      dummy.updateMatrix();
      specMesh.setMatrixAt(i, dummy.matrix);
      specMesh.setColorAt(i, entry.color);
    }
    specMesh.instanceMatrix.needsUpdate = true;
    if (specMesh.instanceColor) specMesh.instanceColor.needsUpdate = true;
    specMesh.computeBoundingSphere();
  };

  applySpectatorMatrices('crowd');
  group.add(specMesh);

  return {
    group,
    totalVisualSeats: filteredSlots.length,
    totalSpectators: spectatorEntries.length,
    setPresentationMode: (mode: 'crowd' | 'seats') => {
      applySpectatorMatrices(mode);
    },
    dispose: () => {
      shellMat.dispose();
      specMat.dispose();
    },
  };
}

/** Helper to compute yaw angle from (x,z) toward focal point (tx,tz) */
export function facePointYaw(x: number, z: number, tx = 0, tz = 0): number {
  return Math.atan2(tx - x, tz - z);
}

/**
 * Generates radial & rectangular stadium fill slots with stair aisle cutouts every N columns
 * so concrete walkways remain visible and realistic.
 */
export function sampleLineSlots(params: {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  spacing: number;
  aisleEvery?: number;
  lookAt?: [number, number];
  seatColorHex?: number;
  occupancyBias?: number;
}): CrowdSlot[] {
  const {
    x0,
    x1,
    z0,
    z1,
    y,
    spacing,
    aisleEvery = 14,
    lookAt = [0, 0],
    seatColorHex,
    occupancyBias,
  } = params;
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const count = Math.max(2, Math.floor(dist / spacing) + 1);
  const out: CrowdSlot[] = [];

  for (let i = 0; i < count; i++) {
    if (aisleEvery > 0 && i > 1 && i < count - 2 && i % aisleEvery === 0) {
      continue; // leave realistic concrete stair aisle
    }
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    out.push({
      x,
      y,
      z,
      yaw: facePointYaw(x, z, lookAt[0], lookAt[1]),
      seatColorHex,
      occupancyBias,
    });
  }
  return out;
}

export function sampleEllipticalRingSlots(params: {
  radiusX: number;
  radiusZ: number;
  y: number;
  centerX?: number;
  centerZ?: number;
  startRad?: number;
  endRad?: number;
  spacing?: number;
  aisleEvery?: number;
  lookAt?: [number, number];
  seatColorHex?: number;
  occupancyBias?: number;
}): CrowdSlot[] {
  const {
    radiusX,
    radiusZ,
    y,
    centerX = 0,
    centerZ = 0,
    startRad = 0,
    endRad = Math.PI * 2,
    spacing = 0.72,
    aisleEvery = 16,
    lookAt = [0, 0],
    seatColorHex,
    occupancyBias,
  } = params;

  const avgR = (radiusX + radiusZ) * 0.5;
  const arcLen = Math.abs(endRad - startRad) * avgR;
  const count = Math.max(4, Math.floor(arcLen / spacing));
  const fullCircle = Math.abs(endRad - startRad) >= Math.PI * 2 - 0.01;
  const out: CrowdSlot[] = [];

  for (let i = 0; i < count; i++) {
    if (aisleEvery > 0 && i % aisleEvery === 0) {
      continue; // leave radial stadium stair aisle
    }
    const t = fullCircle ? i / count : i / Math.max(1, count - 1);
    const a = startRad + (endRad - startRad) * t;
    const x = centerX + Math.sin(a) * radiusX;
    const z = centerZ + Math.cos(a) * radiusZ;
    out.push({
      x,
      y,
      z,
      yaw: facePointYaw(x, z, lookAt[0], lookAt[1]),
      seatColorHex,
      occupancyBias,
    });
  }
  return out;
}
