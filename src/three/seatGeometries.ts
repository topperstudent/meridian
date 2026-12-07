import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SeatData } from '../utils/bookingLogic';

export const SEAT_PALETTES = {
  available: {
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.22,
    roughness: 0.36,
    metalness: 0.22,
  },
  hover: {
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.28,
  },
  selected: {
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.82,
    roughness: 0.2,
    metalness: 0.26,
  },
  myBooked: {
    color: 0xf97316,
    emissive: 0xc2410c,
    emissiveIntensity: 0.56,
    roughness: 0.28,
    metalness: 0.22,
  },
  booked: {
    color: 0xdc2626,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.28,
    roughness: 0.45,
    metalness: 0.14,
  },
};

export interface SeatMaterialPool {
  available: THREE.MeshStandardMaterial;
  hover: THREE.MeshStandardMaterial;
  selected: THREE.MeshStandardMaterial;
  myBooked: THREE.MeshStandardMaterial;
  booked: THREE.MeshStandardMaterial;
}

export function applySeatMeshState(mesh: THREE.Mesh, isHovered: boolean): void {
  const seat: SeatData = mesh.userData.seat;
  const pool = mesh.userData.mats as SeatMaterialPool | undefined;
  let nextMat = pool?.available;
  let yOffset = 0;

  if (seat.status === 'booked') {
    nextMat = seat.bookedByMe ? pool?.myBooked : pool?.booked;
    yOffset = seat.bookedByMe ? 0.06 : 0;
  } else if (seat.status === 'selected') {
    nextMat = pool?.selected;
    yOffset = isHovered ? 0.2 : 0.14;
  } else if (isHovered) {
    nextMat = pool?.hover;
    yOffset = 0.12;
  }

  if (nextMat) {
    mesh.material = nextMat;
  } else {
    let palette = SEAT_PALETTES.available;
    if (seat.status === 'booked') {
      palette = seat.bookedByMe ? SEAT_PALETTES.myBooked : SEAT_PALETTES.booked;
    } else if (seat.status === 'selected') {
      palette = SEAT_PALETTES.selected;
    } else if (isHovered) {
      palette = SEAT_PALETTES.hover;
    }
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(palette.color);
    mat.emissive.setHex(palette.emissive);
    mat.emissiveIntensity = palette.emissiveIntensity;
    mat.roughness = palette.roughness;
    mat.metalness = palette.metalness;
  }
  mesh.position.y = seat.baseY + yOffset;
}

export function animateDynamicSeats(
  seatMeshes: THREE.Mesh[],
  hoveredMesh: THREE.Mesh | null,
  elapsedSec: number
): boolean {
  let active = false;
  let pulsedSelectedMat: THREE.MeshStandardMaterial | null = null;
  let pulsedHoverMat: THREE.MeshStandardMaterial | null = null;

  for (let i = 0; i < seatMeshes.length; i++) {
    const mesh = seatMeshes[i];
    const seat = mesh.userData.seat as SeatData | undefined;
    if (!seat) continue;

    if (seat.status === 'selected') {
      active = true;
      const hoverBoost = mesh === hoveredMesh ? 0.05 : 0;
      const wave = Math.sin(elapsedSec * 3.4 + i * 0.45);
      mesh.position.y = seat.baseY + 0.14 + hoverBoost + wave * 0.038;
      if (!pulsedSelectedMat) {
        pulsedSelectedMat = mesh.material as THREE.MeshStandardMaterial;
        pulsedSelectedMat.emissiveIntensity = 0.8 + Math.sin(elapsedSec * 3.8) * 0.16;
      }
    } else if (mesh === hoveredMesh && seat.status === 'available') {
      active = true;
      mesh.position.y = seat.baseY + 0.12 + Math.sin(elapsedSec * 5.2) * 0.025;
      if (!pulsedHoverMat) {
        pulsedHoverMat = mesh.material as THREE.MeshStandardMaterial;
        pulsedHoverMat.emissiveIntensity = 0.85 + Math.sin(elapsedSec * 5.6) * 0.16;
      }
    }
  }

  return active;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function mergeNonIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

let cachedStandardSeatGeo: THREE.BufferGeometry | null = null;
let cachedReclinerSeatGeo: THREE.BufferGeometry | null = null;

export function createStandardSeatGeometry(): THREE.BufferGeometry {
  if (cachedStandardSeatGeo) return cachedStandardSeatGeo;
  const parts: THREE.BufferGeometry[] = [];

  const basePlate = new THREE.CylinderGeometry(0.16, 0.19, 0.045, 10);
  basePlate.translate(0, 0.022, 0);
  parts.push(basePlate);

  const pedestal = new THREE.CylinderGeometry(0.072, 0.095, 0.24, 8);
  pedestal.translate(0, 0.16, 0);
  parts.push(pedestal);

  const cushionShape = createRoundedRectShape(0.51, 0.45, 0.09);
  const cushion = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.032,
    bevelSegments: 1,
    curveSegments: 2,
  });
  cushion.rotateX(Math.PI / 2);
  cushion.translate(0, 0.35, 0.04);
  parts.push(cushion);

  const backShape = createRoundedRectShape(0.49, 0.47, 0.1);
  const backrest = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: 2,
  });
  backrest.rotateX(-0.15);
  backrest.translate(0, 0.58, -0.2);
  parts.push(backrest);

  const bolsterShape = createRoundedRectShape(0.075, 0.42, 0.03);
  [-0.225, 0.225].forEach((bx) => {
    const bolster = new THREE.ExtrudeGeometry(bolsterShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
      curveSegments: 2,
    });
    bolster.rotateX(-0.15);
    bolster.translate(bx, 0.59, -0.155);
    parts.push(bolster);
  });

  const headShape = createRoundedRectShape(0.39, 0.15, 0.06);
  const headrest = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.028,
    bevelSegments: 1,
    curveSegments: 2,
  });
  headrest.rotateX(-0.08);
  headrest.translate(0, 0.89, -0.22);
  parts.push(headrest);

  const armShape = createRoundedRectShape(0.065, 0.39, 0.028);
  [-0.275, 0.275].forEach((ax) => {
    const armTop = new THREE.ExtrudeGeometry(armShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 1,
      curveSegments: 2,
    });
    armTop.rotateX(Math.PI / 2);
    armTop.translate(ax, 0.485, 0.02);
    parts.push(armTop);

    const armPost = new THREE.CylinderGeometry(0.025, 0.032, 0.16, 6);
    armPost.translate(ax, 0.38, 0.1);
    parts.push(armPost);
  });

  cachedStandardSeatGeo = mergeNonIndexedParts(parts);
  return cachedStandardSeatGeo;
}

export function createReclinerSeatGeometry(): THREE.BufferGeometry {
  if (cachedReclinerSeatGeo) return cachedReclinerSeatGeo;
  const parts: THREE.BufferGeometry[] = [];

  const baseShape = createRoundedRectShape(0.62, 0.6, 0.08);
  const base = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 2,
  });
  base.rotateX(Math.PI / 2);
  base.translate(0, 0.2, 0.04);
  parts.push(base);

  const cushionShape = createRoundedRectShape(0.62, 0.56, 0.1);
  const cushion = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 1,
    curveSegments: 2,
  });
  cushion.rotateX(Math.PI / 2);
  cushion.translate(0, 0.34, 0.06);
  parts.push(cushion);

  const legShape = createRoundedRectShape(0.56, 0.28, 0.06);
  const footrest = new THREE.ExtrudeGeometry(legShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 2,
  });
  footrest.rotateX(Math.PI / 2 + 0.42);
  footrest.translate(0, 0.25, 0.45);
  parts.push(footrest);

  const backShape = createRoundedRectShape(0.6, 0.58, 0.11);
  const backrest = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 1,
    curveSegments: 2,
  });
  backrest.rotateX(-0.24);
  backrest.translate(0, 0.62, -0.25);
  parts.push(backrest);

  const headShape = createRoundedRectShape(0.48, 0.2, 0.07);
  const headrest = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: 2,
  });
  headrest.rotateX(-0.16);
  headrest.translate(0, 0.98, -0.31);
  parts.push(headrest);

  const armShape = createRoundedRectShape(0.11, 0.52, 0.04);
  [-0.36, 0.36].forEach((ax) => {
    const arm = new THREE.ExtrudeGeometry(armShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.028,
      bevelSegments: 1,
      curveSegments: 2,
    });
    arm.rotateX(Math.PI / 2);
    arm.translate(ax, 0.48, 0.04);
    parts.push(arm);
  });

  cachedReclinerSeatGeo = mergeNonIndexedParts(parts);
  return cachedReclinerSeatGeo;
}

export function addSeatMeshes(
  root: THREE.Group,
  seats: SeatData[],
  standardGeo: THREE.BufferGeometry,
  reclinerGeo: THREE.BufferGeometry | null,
  isSoftwareGl: boolean
): { seatMeshes: THREE.Mesh[]; seatsById: Map<string, THREE.Mesh> } {
  const seatsGroup = new THREE.Group();
  root.add(seatsGroup);
  const seatMeshes: THREE.Mesh[] = [];
  const seatsById = new Map<string, THREE.Mesh>();

  const pooledMats: SeatMaterialPool = {
    available: new THREE.MeshStandardMaterial(SEAT_PALETTES.available),
    hover: new THREE.MeshStandardMaterial(SEAT_PALETTES.hover),
    selected: new THREE.MeshStandardMaterial(SEAT_PALETTES.selected),
    myBooked: new THREE.MeshStandardMaterial(SEAT_PALETTES.myBooked),
    booked: new THREE.MeshStandardMaterial(SEAT_PALETTES.booked),
  };

  for (const seat of seats) {
    const geo =
      reclinerGeo && seat.tierKey === 'recliner' ? reclinerGeo : standardGeo;
    const mesh = new THREE.Mesh(geo, pooledMats.available);
    mesh.position.set(seat.x, seat.y, seat.z);
    mesh.lookAt(seat.lookAt[0], seat.y, seat.lookAt[2]);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    mesh.userData = { seat, mats: pooledMats };

    applySeatMeshState(mesh, false);
    seatsGroup.add(mesh);
    seatMeshes.push(mesh);
    seatsById.set(seat.id, mesh);
  }

  return { seatMeshes, seatsById };
}
