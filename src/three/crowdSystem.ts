import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SeatData } from '../utils/bookingLogic';
import { createAnimeToonMaterial } from './animeMaterials';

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
 * Low-poly molded anime stadium shell seat (seat pan + contoured backrest + riser bracket).
 * ~36 triangles per instance so thousands of crisp seats render in a single instanced draw call.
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
 * Generates an InstancedMesh of clean architectural stadium shell seats without crowd figures.
 * Retains setPresentationMode as a no-op for caller compatibility.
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
    baseSeatColor = 0x1d4ed8,
    altSeatColor = 0x1e3a8a,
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
    }

    if (hideOverlappingInteractiveSeats && overlapsInteractive) {
      continue;
    }
    filteredSlots.push(slot);
  }

  const shellGeo = createCompactShellSeatGeometry();
  const shellMat = createAnimeToonMaterial({
    color: 0xffffff,
    emissive: 0x0f172a,
    emissiveIntensity: 0.12,
  });

  const shellCount = Math.max(1, filteredSlots.length);
  const shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, shellCount);
  shellMesh.raycast = () => {};
  shellMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const baseColorObj = new THREE.Color(baseSeatColor);
  const altColorObj = new THREE.Color(altSeatColor);

  for (let i = 0; i < filteredSlots.length; i++) {
    const slot = filteredSlots[i];
    dummy.position.set(slot.x, slot.y, slot.z);
    dummy.rotation.set(0, slot.yaw + (rng() - 0.5) * 0.025, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shellMesh.setMatrixAt(i, dummy.matrix);

    if (slot.seatColorHex !== undefined) {
      tmpColor.setHex(slot.seatColorHex);
    } else {
      tmpColor.copy(i % 8 === 0 ? altColorObj : baseColorObj);
    }
    // Subtle anime row shade variance without random multi-color clutter
    const shade = 0.92 + rng() * 0.14;
    tmpColor.multiplyScalar(shade);
    shellMesh.setColorAt(i, tmpColor);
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

  return {
    group,
    totalVisualSeats: filteredSlots.length,
    totalSpectators: 0,
    setPresentationMode: () => {
      // Pure seat architecture mode (no spectator characters)
    },
    dispose: () => {
      shellMat.dispose();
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
      continue;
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
      continue;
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
