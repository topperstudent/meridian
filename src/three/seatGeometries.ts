import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SeatData } from '../utils/bookingLogic';

export const SEAT_PALETTES = {
  available: {
    color: 0x0ea5e9,
    emissive: 0x063268,
    emissiveIntensity: 0.34,
    roughness: 0.34,
    metalness: 0.22,
  },
  hover: {
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.05,
    roughness: 0.18,
    metalness: 0.28,
  },
  selected: {
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 1.05,
    roughness: 0.18,
    metalness: 0.28,
  },
  booked: {
    color: 0x451a22,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    roughness: 0.86,
    metalness: 0.06,
  },
};

export function applySeatMeshState(mesh: THREE.Mesh, isHovered: boolean): void {
  const seat: SeatData = mesh.userData.seat;
  let palette = SEAT_PALETTES.available;
  let yOffset = 0;

  if (seat.status === 'booked') {
    palette = SEAT_PALETTES.booked;
    yOffset = 0;
  } else if (seat.status === 'selected') {
    palette = SEAT_PALETTES.selected;
    yOffset = isHovered ? 0.2 : 0.14;
  } else if (isHovered) {
    palette = SEAT_PALETTES.hover;
    yOffset = 0.12;
  }

  const mat = mesh.material as THREE.MeshStandardMaterial;
  mat.color.setHex(palette.color);
  mat.emissive.setHex(palette.emissive);
  mat.emissiveIntensity = palette.emissiveIntensity;
  mat.roughness = palette.roughness;
  mat.metalness = palette.metalness;
  mesh.position.y = seat.baseY + yOffset;
}

export function animateDynamicSeats(
  seatMeshes: THREE.Mesh[],
  hoveredMesh: THREE.Mesh | null,
  elapsedSec: number
): boolean {
  let active = false;

  for (let i = 0; i < seatMeshes.length; i++) {
    const mesh = seatMeshes[i];
    const seat = mesh.userData.seat as SeatData | undefined;
    if (!seat) continue;

    if (seat.status === 'selected') {
      active = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const hoverBoost = mesh === hoveredMesh ? 0.05 : 0;
      const wave = Math.sin(elapsedSec * 3.4 + i * 0.45);
      mesh.position.y = seat.baseY + 0.15 + hoverBoost + wave * 0.042;
      mat.emissiveIntensity = 0.96 + Math.sin(elapsedSec * 4.2 + i * 0.5) * 0.28;
    } else if (mesh === hoveredMesh && seat.status === 'available') {
      active = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mesh.position.y = seat.baseY + 0.12 + Math.sin(elapsedSec * 5.2) * 0.025;
      mat.emissiveIntensity = 1.05 + Math.sin(elapsedSec * 6.0) * 0.22;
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
  return merged;
}

export function createStandardSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const basePlate = new THREE.CylinderGeometry(0.16, 0.19, 0.045, 12);
  basePlate.translate(0, 0.022, 0);
  parts.push(basePlate);

  const pedestal = new THREE.CylinderGeometry(0.072, 0.095, 0.24, 10);
  pedestal.translate(0, 0.16, 0);
  parts.push(pedestal);

  const cushionShape = createRoundedRectShape(0.51, 0.45, 0.09);
  const cushion = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 4,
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
    bevelSegments: 2,
    curveSegments: 4,
  });
  backrest.rotateX(-0.15);
  backrest.translate(0, 0.58, -0.2);
  parts.push(backrest);

  // Ergonomic side bolsters for crisp 4D specular definition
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
    bevelSegments: 2,
    curveSegments: 4,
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
      bevelSegments: 2,
      curveSegments: 3,
    });
    armTop.rotateX(Math.PI / 2);
    armTop.translate(ax, 0.485, 0.02);
    parts.push(armTop);

    const armPost = new THREE.CylinderGeometry(0.025, 0.032, 0.16, 8);
    armPost.translate(ax, 0.38, 0.1);
    parts.push(armPost);
  });

  return mergeNonIndexedParts(parts);
}

export function createReclinerSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const baseShape = createRoundedRectShape(0.62, 0.6, 0.08);
  const base = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 3,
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
    curveSegments: 3,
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
    curveSegments: 3,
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
    curveSegments: 3,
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

  return mergeNonIndexedParts(parts);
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

  for (const seat of seats) {
    const geo =
      reclinerGeo && seat.tierKey === 'recliner' ? reclinerGeo : standardGeo;
    const mat = new THREE.MeshStandardMaterial({
      color: SEAT_PALETTES.available.color,
      emissive: SEAT_PALETTES.available.emissive,
      emissiveIntensity: SEAT_PALETTES.available.emissiveIntensity,
      roughness: SEAT_PALETTES.available.roughness,
      metalness: SEAT_PALETTES.available.metalness,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(seat.x, seat.y, seat.z);
    mesh.lookAt(seat.lookAt[0], seat.y, seat.lookAt[2]);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    mesh.userData = { seat };

    applySeatMeshState(mesh, false);
    seatsGroup.add(mesh);
    seatMeshes.push(mesh);
    seatsById.set(seat.id, mesh);
  }

  return { seatMeshes, seatsById };
}
