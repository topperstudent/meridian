import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EventItem, VenueLocationOption } from '../data/events';
import type { SeatData } from '../utils/bookingLogic';
import {
  createArenaFloorTexture,
  createCinemaCarpetTexture,
  createCinemaScreenTexture,
  createExitSignTexture,
  createFootballPitchTexture,
  createGoalNetTexture,
  createLedBoardTexture,
  createMatchScoreboardTexture,
  createStadiumApronTexture,
  createStageScreenTexture,
} from './venueTextures';

export interface VenueCameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface BuiltVenueScene {
  root: THREE.Group;
  seatMeshes: THREE.Mesh[];
  seatsById: Map<string, THREE.Mesh>;
  presets: {
    overview: VenueCameraPreset;
    front: VenueCameraPreset;
  };
  dispose: () => void;
}

export const SEAT_PALETTES = {
  available: {
    color: 0x0ea5e9,
    emissive: 0x052852,
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.12,
  },
  hover: {
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.18,
  },
  selected: {
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.95,
    roughness: 0.24,
    metalness: 0.18,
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
    yOffset = isHovered ? 0.18 : 0.12;
  } else if (isHovered) {
    palette = SEAT_PALETTES.hover;
    yOffset = 0.1;
  }

  const mat = mesh.material as THREE.MeshStandardMaterial;
  mat.color.setHex(palette.color);
  mat.emissive.setHex(palette.emissive);
  mat.emissiveIntensity = palette.emissiveIntensity;
  mat.roughness = palette.roughness;
  mat.metalness = palette.metalness;
  mesh.position.y = seat.baseY + yOffset;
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

function createStandardSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Floor mounting base plate + tapered column pedestal
  const basePlate = new THREE.CylinderGeometry(0.16, 0.18, 0.04, 10);
  basePlate.translate(0, 0.02, 0);
  parts.push(basePlate);

  const pedestal = new THREE.CylinderGeometry(0.07, 0.09, 0.24, 8);
  pedestal.translate(0, 0.16, 0);
  parts.push(pedestal);

  // Beveled ergonomic contoured seat cushion (extruded rounded profile)
  const cushionShape = createRoundedRectShape(0.5, 0.44, 0.08);
  const cushion = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: 3,
  });
  cushion.rotateX(Math.PI / 2);
  cushion.translate(0, 0.35, 0.04);
  parts.push(cushion);

  // Sculpted lumbar backrest
  const backShape = createRoundedRectShape(0.48, 0.46, 0.09);
  const backrest = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.028,
    bevelSegments: 1,
    curveSegments: 3,
  });
  backrest.rotateX(-0.15);
  backrest.translate(0, 0.58, -0.2);
  parts.push(backrest);

  // Plush padded headrest bolster
  const headShape = createRoundedRectShape(0.38, 0.14, 0.05);
  const headrest = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 3,
  });
  headrest.rotateX(-0.08);
  headrest.translate(0, 0.88, -0.22);
  parts.push(headrest);

  // Contoured armrests + side supports
  const armShape = createRoundedRectShape(0.06, 0.38, 0.025);
  [-0.27, 0.27].forEach((ax) => {
    const armTop = new THREE.ExtrudeGeometry(armShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 1,
      curveSegments: 2,
    });
    armTop.rotateX(Math.PI / 2);
    armTop.translate(ax, 0.48, 0.02);
    parts.push(armTop);

    const armPost = new THREE.CylinderGeometry(0.025, 0.03, 0.16, 6);
    armPost.translate(ax, 0.38, 0.1);
    parts.push(armPost);
  });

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

function createReclinerSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Plush wide recliner plinth base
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

  // Deep cushioned seat pan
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

  // Extended padded leg-rest apron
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

  // Tall sculpted winged backrest + plush headrest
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

  // Wide padded club armrests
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

function addSeatMeshes(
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

export function buildVenueScene(
  event: EventItem,
  seats: SeatData[],
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  onTextureReady?: () => void,
  venueChoice?: VenueLocationOption
): BuiltVenueScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const standardSeatGeo = createStandardSeatGeometry();
  disposables.push(standardSeatGeo);

  if (event.venueType === 'cinema') {
    const reclinerGeo = createReclinerSeatGeometry();
    disposables.push(reclinerGeo);

    const vibe = venueChoice?.vibe ?? 'crimson';
    const vibePalette =
      vibe === 'cobalt'
        ? {
            wall: 0x0d1424,
            rib: 0x16243d,
            sconce: 0x93c5fd,
            cove: 0x38bdf8,
            curtain: 0x0f2547,
            wash: 0x0284c7,
            carpetBg: '#0b1220',
            carpetWeave: 'rgba(56, 189, 248, 0.16)',
          }
        : vibe === 'emerald'
        ? {
            wall: 0x0b1716,
            rib: 0x132b27,
            sconce: 0xfde68a,
            cove: 0x10b981,
            curtain: 0x0b3b2e,
            wash: 0x059669,
            carpetBg: '#0a1614',
            carpetWeave: 'rgba(16, 185, 129, 0.16)',
          }
        : {
            wall: 0x180e19,
            rib: 0x2a1423,
            sconce: 0xfde68a,
            cove: 0xfb7185,
            curtain: 0x4c0d1f,
            wash: 0xbe123c,
            carpetBg: '#160d14',
            carpetWeave: 'rgba(190, 18, 60, 0.16)',
          };

    // Cinema auditorium atmospheric lighting
    const hemi = new THREE.HemisphereLight(0x9bb2e6, 0x240b16, 0.88);
    root.add(hemi);

    const key = new THREE.DirectionalLight(0xffe4c4, 1.12);
    key.position.set(10, 22, 16);
    root.add(key);

    const screenLight = new THREE.PointLight(
      event.screenTheme ? event.screenTheme.primary : 0xf59e0b,
      34,
      40,
      1.3
    );
    screenLight.position.set(0, 5.2, -11.2);
    root.add(screenLight);

    const auditoriumWash = new THREE.PointLight(vibePalette.wash, 20, 32, 1.4);
    auditoriumWash.position.set(0, 7.6, 4);
    root.add(auditoriumWash);

    // Plush woven cinema carpet floor
    const carpetTex = createCinemaCarpetTexture(
      maxAnisotropy,
      vibePalette.carpetBg,
      vibePalette.carpetWeave
    );
    disposables.push(carpetTex);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carpetTex,
      roughness: 0.92,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(25, 39), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 2);
    root.add(floor);

    // Fluted acoustic side walls with warm sconce washes + cove trim
    const wallMat = new THREE.MeshStandardMaterial({
      color: vibePalette.wall,
      roughness: 0.82,
      metalness: 0.15,
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: vibePalette.rib,
      roughness: 0.52,
      metalness: 0.35,
    });
    const sconceMat = new THREE.MeshStandardMaterial({
      color: vibePalette.sconce,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const coveMat = new THREE.MeshStandardMaterial({
      color: vibePalette.cove,
      emissive: vibePalette.wash,
      emissiveIntensity: 1.25,
      roughness: 0.3,
    });

    [-11.8, 11.8].forEach((sideX) => {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 11.8, 37), wallMat);
      sideWall.position.set(sideX, 5.9, 2.2);
      root.add(sideWall);

      const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 36), coveMat);
      coveStrip.position.set(sideX + (sideX < 0 ? 0.36 : -0.36), 11.2, 2.2);
      root.add(coveStrip);

      for (let z = -11; z <= 16; z += 4.5) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 11.4, 0.45), ribMat);
        rib.position.set(sideX + (sideX < 0 ? 0.38 : -0.38), 5.7, z);
        root.add(rib);

        const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.24), sconceMat);
        sconce.position.set(sideX + (sideX < 0 ? 0.55 : -0.55), 5.2, z);
        root.add(sconce);
      }
    });

    // High acoustic ceiling baffles & recessed auditorium cove lights (above overview sightline)
    const baffleMat = new THREE.MeshStandardMaterial({
      color: 0x0e1018,
      roughness: 0.85,
      metalness: 0.2,
    });
    for (let bz = -13.5; bz <= 10.5; bz += 4.0) {
      const baffle = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.34, 0.85), baffleMat);
      baffle.position.set(0, 11.65, bz);
      root.add(baffle);

      [-7.2, 0, 7.2].forEach((lx) => {
        const downlight = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 8), sconceMat);
        downlight.position.set(lx, 11.44, bz);
        root.add(downlight);
      });
    }

    // Glowing architectural EXIT signs flanking screen apron
    const exitTex = createExitSignTexture(maxAnisotropy);
    disposables.push(exitTex);
    const exitMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: exitTex,
      emissive: 0x22c55e,
      emissiveMap: exitTex,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    [-10.6, 10.6].forEach((ex) => {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.14), exitMat);
      sign.position.set(ex, 1.65, -13.0);
      root.add(sign);
    });

    // Rear auditorium wall + Dolby projection booth window
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(24.2, 10.6, 0.7), wallMat);
    rearWall.position.set(0, 5.3, 20.5);
    root.add(rearWall);

    const boothWindow = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.15, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.2,
        roughness: 0.15,
      })
    );
    boothWindow.position.set(0, 8.9, 20.1);
    root.add(boothWindow);

    // Projector light cone
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const projectorBeam = new THREE.Mesh(new THREE.ConeGeometry(7.2, 34, 24, 1, true), beamMat);
    projectorBeam.position.set(0, 7.0, 2.8);
    projectorBeam.lookAt(0, 4.7, -14.8);
    projectorBeam.rotateX(Math.PI / 2);
    root.add(projectorBeam);

    // Giant Curved IMAX Screen displaying live movie artwork + proscenium curtains
    const screenTex = createCinemaScreenTexture(
      event.title,
      event.screenTheme?.primary ?? '#f59e0b',
      event.screenTheme?.secondary ?? '#0ea5e9',
      venueChoice?.hallOrGround ?? event.screenTheme?.label ?? 'IMAX LASER',
      maxAnisotropy,
      event.image,
      onTextureReady
    );
    screenTex.wrapS = THREE.RepeatWrapping;
    screenTex.repeat.set(-1, 1);
    disposables.push(screenTex);

    const screenGeo = new THREE.CylinderGeometry(28, 28, 8.4, 42, 1, true, Math.PI - 0.35, 0.7);
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.96,
      roughness: 0.32,
      side: THREE.BackSide,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 5.2, 12.6);
    root.add(screenMesh);

    // Proscenium stage apron & velvet curtain drapes framing the screen
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(21.2, 0.7, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x1b111b, roughness: 0.78 })
    );
    apron.position.set(0, 0.35, -13.6);
    root.add(apron);

    const curtainMat = new THREE.MeshStandardMaterial({
      color: vibePalette.curtain,
      roughness: 0.85,
      metalness: 0.08,
    });
    [-10.4, 10.4].forEach((cx) => {
      const drape = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9.4, 0.8), curtainMat);
      drape.position.set(cx, 4.7, -14.3);
      root.add(drape);
    });

    const screenTopTrim = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.42, 0.6), ribMat);
    screenTopTrim.position.set(0, 9.5, -14.7);
    root.add(screenTopTrim);

    // Curved stepped risers + warm LED aisle step lights
    const tierHeights = [
      { z: -6.5, y: 0.35, h: 0.35 },
      { z: -4.4, y: 0.85, h: 0.85 },
      { z: -2.3, y: 1.35, h: 1.35 },
      { z: 0.5, y: 2.15, h: 2.15 },
      { z: 2.6, y: 2.75, h: 2.75 },
      { z: 4.7, y: 3.35, h: 3.35 },
      { z: 6.8, y: 3.95, h: 3.95 },
      { z: 8.9, y: 4.55, h: 4.55 },
      { z: 12.1, y: 5.85, h: 1.2 },
      { z: 14.5, y: 6.65, h: 2.0 },
      { z: 16.9, y: 7.45, h: 2.8 },
    ];

    const riserMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carpetTex,
      roughness: 0.85,
      metalness: 0.08,
    });
    const stepLightMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });

    for (const r of tierHeights) {
      // Gently curved step riser built from 3 angled segments to match curved seat arc
      const centerStep = new THREE.Mesh(new THREE.BoxGeometry(10.6, r.h, 2.15), riserMat);
      centerStep.position.set(0, r.y - r.h / 2, r.z - 0.12);
      root.add(centerStep);

      [-1, 1].forEach((side) => {
        const wingStep = new THREE.Mesh(new THREE.BoxGeometry(6.4, r.h, 2.15), riserMat);
        wingStep.position.set(side * 8.1, r.y - r.h / 2, r.z - 0.65);
        wingStep.rotation.y = side * -0.11;
        root.add(wingStep);
      });

      [-4.9, 4.9].forEach((aisleX) => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.65), stepLightMat);
        strip.position.set(aisleX, r.y + 0.02, r.z - (aisleX * aisleX) * 0.011);
        root.add(strip);
      });
    }

    // Balcony support slab & sleek glass front railing
    const balconySlab = new THREE.Mesh(new THREE.BoxGeometry(22.2, 0.35, 7.6), riserMat);
    balconySlab.position.set(0, 4.55, 14.3);
    root.add(balconySlab);

    const balconyWall = new THREE.Mesh(
      new THREE.BoxGeometry(22.2, 0.45, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.2,
        metalness: 0.65,
        transparent: true,
        opacity: 0.68,
      })
    );
    balconyWall.position.set(0, 5.72, 10.75);
    root.add(balconyWall);

    const { seatMeshes, seatsById } = addSeatMeshes(
      root,
      seats,
      standardSeatGeo,
      reclinerGeo,
      isSoftwareGl
    );

    return {
      root,
      seatMeshes,
      seatsById,
      presets: {
        overview: {
          position: new THREE.Vector3(8.6, 10.4, 18.8),
          target: new THREE.Vector3(0, 3.6, -4.5),
        },
        front: {
          position: new THREE.Vector3(0, 3.2, 4.5),
          target: new THREE.Vector3(0, 4.8, -14.8),
        },
      },
      dispose: () => {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  if (event.venueType === 'football') {
    const match = event.matchMeta ?? {
      competition: 'CHAMPIONSHIP DERBY',
      homeTeam: 'Home FC',
      awayTeam: 'Away FC',
      homeShort: 'HOME',
      awayShort: 'AWAY',
      homeColor: '#0284c7',
      awayColor: '#991b1b',
    };
    const groundName = venueChoice?.name ?? event.venueName;
    const groundArea = venueChoice?.areaTag ?? event.city;
    const turfStripes =
      venueChoice?.vibe === 'emerald'
        ? { dark: '#14532d', light: '#166534' }
        : venueChoice?.vibe === 'crimson'
        ? { dark: '#155e3b', light: '#1a7a4a' }
        : { dark: '#14532d', light: '#15803d' };

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0b1a14, 0.9);
    root.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ed, 1.42);
    key.position.set(22, 38, 24);
    root.add(key);

    const pitchFill = new THREE.DirectionalLight(0xdbeafe, 0.65);
    pitchFill.position.set(-20, 32, -18);
    root.add(pitchFill);

    // Textured surrounding athletic track & ground apron
    const apronTex = createStadiumApronTexture(
      maxAnisotropy,
      venueChoice?.vibe === 'crimson' ? 'rgba(244, 63, 94, 0.16)' : 'rgba(56, 189, 248, 0.14)'
    );
    disposables.push(apronTex);
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: apronTex,
      roughness: 0.86,
      metalness: 0.1,
    });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(96, 84), apronMat);
    apron.rotation.x = -Math.PI / 2;
    root.add(apron);

    // 2K Emerald Mowed Football Pitch
    const pitchTex = createFootballPitchTexture(maxAnisotropy, turfStripes.dark, turfStripes.light);
    disposables.push(pitchTex);
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(37, 25),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pitchTex,
        roughness: 0.82,
        metalness: 0.04,
      })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.04;
    root.add(pitch);

    // 3D Goalposts + Woven Cross-Grid Goal Nets
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      metalness: 0.65,
    });
    const netTex = createGoalNetTexture(maxAnisotropy);
    disposables.push(netTex);
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    [-1, 1].forEach((signX) => {
      const gx = signX * 16.55;
      const goalW = 4.6;
      const goalH = 1.65;
      const goalD = 1.35;

      const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalH, 10), postMat);
      leftPost.position.set(gx, goalH / 2 + 0.04, -goalW / 2);
      root.add(leftPost);

      const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalH, 10), postMat);
      rightPost.position.set(gx, goalH / 2 + 0.04, goalW / 2);
      root.add(rightPost);

      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goalW + 0.14, 10), postMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(gx, goalH + 0.04, 0);
      root.add(crossbar);

      // Rear net stanchion poles + woven back/side/top netting planes
      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH), netMat);
      backNet.rotation.y = Math.PI / 2;
      backNet.position.set(gx + signX * goalD, goalH / 2 + 0.04, 0);
      root.add(backNet);

      const topNet = new THREE.Mesh(new THREE.PlaneGeometry(goalD, goalW), netMat);
      topNet.rotation.x = Math.PI / 2;
      topNet.position.set(gx + signX * (goalD / 2), goalH + 0.04, 0);
      root.add(topNet);

      [-goalW / 2, goalW / 2].forEach((szNet) => {
        const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(goalD, goalH), netMat);
        sideNet.position.set(gx + signX * (goalD / 2), goalH / 2 + 0.04, szNet);
        root.add(sideNet);
      });
    });

    // 4 Corner Flags + Corner Broadcast Camera Tripods
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    [
      [-16.55, -10.9],
      [16.55, -10.9],
      [-16.55, 10.9],
      [16.55, 10.9],
    ].forEach(([fx, fz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), postMat);
      pole.position.set(fx, 0.49, fz);
      root.add(pole);

      const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.2), flagMat);
      pennant.position.set(fx + 0.16, 0.82, fz);
      root.add(pennant);
    });

    const camTripodMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
    [
      [-18.2, -11.6],
      [18.2, 11.6],
    ].forEach(([cx, cz]) => {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 1.1, 6), camTripodMat);
      stand.position.set(cx, 0.55, cz);
      root.add(stand);

      const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.32), camTripodMat);
      camBody.position.set(cx, 1.18, cz);
      camBody.lookAt(0, 0.5, 0);
      root.add(camBody);
    });

    // Team Technical Dugouts on North Touchline with team color accents
    const dugoutMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.6,
    });
    const homeDugoutMat = new THREE.MeshStandardMaterial({
      color: match.homeColor,
      emissive: match.homeColor,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const awayDugoutMat = new THREE.MeshStandardMaterial({
      color: match.awayColor,
      emissive: match.awayColor,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });

    [-6.5, 6.5].forEach((dx, idx) => {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.92, 1.05), dugoutMat);
      bench.position.set(dx, 0.46, -11.95);
      root.add(bench);

      const canopyRoof = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 0.12, 1.2),
        idx === 0 ? homeDugoutMat : awayDugoutMat
      );
      canopyRoof.position.set(dx, 1.0, -11.95);
      root.add(canopyRoof);
    });

    // Illuminated Match & Area LED Perimeter Ad Boards
    const ledBanner = `${match.homeTeam.toUpperCase()}  vs  ${match.awayTeam.toUpperCase()}  ·  ${groundName.toUpperCase()}`;
    const ledTex = createLedBoardTexture(maxAnisotropy, ledBanner, match.homeColor, match.awayColor);
    disposables.push(ledTex);
    const adMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ledTex,
      emissive: 0xffffff,
      emissiveMap: ledTex,
      emissiveIntensity: 0.72,
      roughness: 0.28,
    });
    [-12.8, 12.8].forEach((zAd) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(32, 0.72, 0.18), adMat);
      board.position.set(0, 0.38, zAd);
      root.add(board);
    });
    [-19.2, 19.2].forEach((xAd) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 22), adMat);
      board.position.set(xAd, 0.38, 0);
      root.add(board);
    });

    // 4 Corner Floodlight Towers + Soft Floodlight Haze Cones
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.8,
      roughness: 0.3,
    });
    const floodLampMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.3,
    });
    const floodConeMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.032,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    [
      [-26, -21],
      [26, -21],
      [-26, 21],
      [26, 21],
    ].forEach(([tx, tz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 18, 10), towerMat);
      pole.position.set(tx, 9.0, tz);
      root.add(pole);

      const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.7, 0.55), floodLampMat);
      head.position.set(tx, 17.6, tz);
      head.lookAt(0, 0, 0);
      root.add(head);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(7.8, 24, 16, 1, true), floodConeMat);
      cone.position.set(tx * 0.56, 10.2, tz * 0.56);
      cone.lookAt(0, 0.2, 0);
      cone.rotateX(Math.PI / 2);
      root.add(cone);
    });

    // Giant Stadium Jumbotron Scoreboard above North Stand
    const scoreboardTex = createMatchScoreboardTexture(maxAnisotropy, {
      competition: match.competition,
      homeShort: match.homeShort,
      awayShort: match.awayShort,
      homeColor: match.homeColor,
      awayColor: match.awayColor,
      kickoff: event.showtimes[0] ?? '19:30',
      groundLine: `${groundName.toUpperCase()} · ${groundArea.toUpperCase()}`,
    });
    disposables.push(scoreboardTex);

    [-4.6, 4.6].forEach((sxLeg) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.42), towerMat);
      leg.position.set(sxLeg, 9.8, -27.3);
      root.add(leg);
    });
    const jumbotronHousing = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 6.1, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.75, roughness: 0.3 })
    );
    jumbotronHousing.position.set(0, 12.3, -27.3);
    root.add(jumbotronHousing);

    const jumbotronScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(11.4, 5.5),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: scoreboardTex,
        emissive: 0xffffff,
        emissiveMap: scoreboardTex,
        emissiveIntensity: 0.92,
        roughness: 0.28,
      })
    );
    jumbotronScreen.position.set(0, 12.3, -26.96);
    root.add(jumbotronScreen);

    // Tiered Stadium Concrete Stands + Architectural Canopy Beams
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x131b2b,
      roughness: 0.8,
      metalness: 0.18,
    });
    const standTrimMat = new THREE.MeshStandardMaterial({
      color: venueChoice?.vibe === 'crimson' ? 0xf59e0b : 0x22c55e,
      emissive: venueChoice?.vibe === 'crimson' ? 0xd97706 : 0x16a34a,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });

    const touchSteps = [
      { distZ: 14.5, y: 0.75, depth: 2.2 },
      { distZ: 17.0, y: 1.9, depth: 2.3 },
      { distZ: 19.2, y: 2.95, depth: 2.3 },
      { distZ: 22.8, y: 5.2, depth: 2.4 },
      { distZ: 25.2, y: 6.45, depth: 2.5 },
    ];

    [-1, 1].forEach((sz) => {
      for (const step of touchSteps) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(32.5, step.y, step.depth), standMat);
        mesh.position.set(0, step.y / 2, sz * step.distZ);
        root.add(mesh);
      }

      const concourseWall = new THREE.Mesh(new THREE.BoxGeometry(33.4, 8.8, 0.7), standMat);
      concourseWall.position.set(0, 4.4, sz * 26.8);
      root.add(concourseWall);

      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(33.4, 0.35, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
      );
      canopy.position.set(0, 9.0, sz * 27.6);
      root.add(canopy);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(32.5, 0.14, 0.14), standTrimMat);
      trim.position.set(0, 0.78, sz * 13.35);
      root.add(trim);
    });

    const goalSteps = [
      { distX: 21.6, y: 1.9, depth: 2.3 },
      { distX: 23.8, y: 2.95, depth: 2.3 },
      { distX: 27.4, y: 5.2, depth: 2.4 },
      { distX: 29.8, y: 6.45, depth: 2.5 },
    ];

    [-1, 1].forEach((sx) => {
      for (const step of goalSteps) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(step.depth, step.y, 23.8), standMat);
        mesh.position.set(sx * step.distX, step.y / 2, 0);
        root.add(mesh);
      }

      const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.4, 24.6), standMat);
      endWall.position.set(sx * 31.4, 4.2, 0);
      root.add(endWall);

      const goalTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 23.8), standTrimMat);
      goalTrim.position.set(sx * 20.4, 1.92, 0);
      root.add(goalTrim);
    });

    const { seatMeshes, seatsById } = addSeatMeshes(root, seats, standardSeatGeo, null, isSoftwareGl);

    return {
      root,
      seatMeshes,
      seatsById,
      presets: {
        overview: {
          position: new THREE.Vector3(28, 28, 34),
          target: new THREE.Vector3(0, 1.2, 0),
        },
        front: {
          position: new THREE.Vector3(0, 5.4, 15.5),
          target: new THREE.Vector3(0, 0.5, -2),
        },
      },
      dispose: () => {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // 'show' — Concert Arena
  const ARC_CENTER_Z = -9.5;
  const hemi = new THREE.HemisphereLight(0x7ca6e8, 0x0b0f1b, 0.85);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff1dc, 1.32);
  key.position.set(22, 42, 26);
  root.add(key);

  const stageSpotL = new THREE.SpotLight(0x38bdf8, 88, 55, Math.PI / 5, 0.55, 1.4);
  stageSpotL.position.set(-10, 15, -6);
  stageSpotL.target.position.set(0, 1.4, -12.5);
  root.add(stageSpotL.target);
  root.add(stageSpotL);

  const stageSpotR = new THREE.SpotLight(0xfbbf24, 88, 55, Math.PI / 5, 0.55, 1.4);
  stageSpotR.position.set(10, 15, -6);
  stageSpotR.target.position.set(0, 1.4, -12.5);
  root.add(stageSpotR.target);
  root.add(stageSpotR);

  const stageGlow = new THREE.PointLight(0x38bdf8, 30, 32, 1.4);
  stageGlow.position.set(0, 4.5, -11);
  root.add(stageGlow);

  const floorTex = createArenaFloorTexture(maxAnisotropy);
  disposables.push(floorTex);
  const arenaFloor = new THREE.Mesh(
    new THREE.CircleGeometry(54, 72),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.72,
      metalness: 0.15,
    })
  );
  arenaFloor.rotation.x = -Math.PI / 2;
  root.add(arenaFloor);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x0f1626,
    roughness: 0.8,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const outerBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(
      39.5,
      37.2,
      13.6,
      48,
      1,
      true,
      THREE.MathUtils.degToRad(-70),
      THREE.MathUtils.degToRad(140)
    ),
    wallMat
  );
  outerBowl.position.set(0, 6.8, ARC_CENTER_Z);
  root.add(outerBowl);

  const upperRim = new THREE.Mesh(
    new THREE.TorusGeometry(39.5, 0.32, 10, 48, THREE.MathUtils.degToRad(140)),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
  );
  upperRim.rotation.x = Math.PI / 2;
  upperRim.rotation.z = THREE.MathUtils.degToRad(20);
  upperRim.position.set(0, 13.6, ARC_CENTER_Z);
  root.add(upperRim);

  // Stage Group
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, 0, -14);
  root.add(stageGroup);

  const stageBodyMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.42,
    metalness: 0.45,
  });
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.4, 8.8), stageBodyMat);
  mainDeck.position.set(0, 0.7, 0);
  stageGroup.add(mainDeck);

  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.25, 6.2), stageBodyMat);
  catwalk.position.set(0, 0.625, 6.8);
  stageGroup.add(catwalk);

  const cyanTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const deckStrip = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.14, 0.14), cyanTrimMat);
  deckStrip.position.set(0, 1.38, 4.42);
  stageGroup.add(deckStrip);

  const catFrontStrip = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.12, 0.14), goldTrimMat);
  catFrontStrip.position.set(0, 1.23, 9.92);
  stageGroup.add(catFrontStrip);

  const centerPad = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.8, 0.22, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.7 })
  );
  centerPad.position.set(0, 1.51, 0.8);
  stageGroup.add(centerPad);

  const centerRing = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.07, 10, 40), goldTrimMat);
  centerRing.rotation.x = Math.PI / 2;
  centerRing.position.set(0, 1.44, 0.8);
  stageGroup.add(centerRing);

  // Stage Piano/Console & Mic Stand Silhouettes + Monitor Wedges
  const instrMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    metalness: 0.75,
    roughness: 0.25,
  });
  const pianoBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 1.4), instrMat);
  pianoBody.position.set(0, 1.98, 0.6);
  stageGroup.add(pianoBody);

  const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.55, 8), instrMat);
  micPole.position.set(0, 2.02, 8.8);
  stageGroup.add(micPole);

  [-1.4, 1.4].forEach((mx) => {
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.34, 0.45), instrMat);
    wedge.position.set(mx, 1.42, 9.4);
    wedge.rotation.x = -0.3;
    stageGroup.add(wedge);
  });

  const stageScreenTex = createStageScreenTexture(
    maxAnisotropy,
    event.title,
    venueChoice?.name ?? 'LIVE ARENA TOUR'
  );
  disposables.push(stageScreenTex);
  const backdropFrame = new THREE.Mesh(
    new THREE.BoxGeometry(16.8, 6.8, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x0b0f19, metalness: 0.8, roughness: 0.28 })
  );
  backdropFrame.position.set(0, 4.8, -4.1);
  stageGroup.add(backdropFrame);

  const backdropScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(16.0, 6.1),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stageScreenTex,
      emissive: 0xffffff,
      emissiveMap: stageScreenTex,
      emissiveIntensity: 1.05,
      roughness: 0.3,
    })
  );
  backdropScreen.position.set(0, 4.8, -3.86);
  stageGroup.add(backdropScreen);

  // Flanking IMAG Vertical Side LED Screens
  const imagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stageScreenTex,
    emissive: 0xffffff,
    emissiveMap: stageScreenTex,
    emissiveIntensity: 0.85,
    roughness: 0.32,
  });
  [-12.2, 12.2].forEach((ix) => {
    const imagFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 5.2, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x0b0f19, metalness: 0.75, roughness: 0.3 })
    );
    imagFrame.position.set(ix, 5.4, -2.5);
    imagFrame.rotation.y = ix < 0 ? 0.28 : -0.28;
    stageGroup.add(imagFrame);

    const imagFace = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 4.8), imagMat);
    imagFace.position.set(ix, 5.4, -2.31);
    imagFace.rotation.y = ix < 0 ? 0.28 : -0.28;
    stageGroup.add(imagFace);
  });

  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.25,
  });
  [-9.8, 9.8].forEach((xp) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 11.2, 0.75), trussMat);
    pillar.position.set(xp, 5.6, -3.6);
    stageGroup.add(pillar);

    const speakerStack = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 3.4, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.55, metalness: 0.35 })
    );
    speakerStack.position.set(xp * 0.94, 7.6, -1.8);
    stageGroup.add(speakerStack);
  });

  const topCrossTruss = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.48, 0.55), trussMat);
  topCrossTruss.position.set(0, 11.4, -3.6);
  stageGroup.add(topCrossTruss);

  [-4.8, 4.8].forEach((xa) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 4.4), trussMat);
    arm.position.set(xa, 11.4, -1.5);
    stageGroup.add(arm);
  });

  const overheadTruss = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.22, 10, 40), trussMat);
  overheadTruss.rotation.x = Math.PI / 2;
  overheadTruss.position.set(0, 11.4, 0.6);
  stageGroup.add(overheadTruss);

  const beamMatCyan = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMatGold = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const bx = Math.cos(angle) * 6.8;
    const bz = 0.6 + Math.sin(angle) * 6.8;
    const fixture = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.45, 10),
      i % 2 === 0 ? cyanTrimMat : goldTrimMat
    );
    fixture.position.set(bx, 11.15, bz);
    stageGroup.add(fixture);

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 10.2, 16, 1, true),
      i % 2 === 0 ? beamMatCyan : beamMatGold
    );
    beam.position.set(bx * 0.55, 6.2, bz * 0.55 + 0.3);
    beam.lookAt(0, 1.4, 0.8);
    beam.rotateX(Math.PI / 2);
    stageGroup.add(beam);
  }

  // Tiered Curved Platforms
  const platformTiers = [
    {
      stepH: 0.36,
      trimColor: 0xf59e0b,
      riserColor: 0x161f33,
      rows: [
        { radius: 9.6, y: 0.24 },
        { radius: 11.5, y: 0.6 },
        { radius: 13.4, y: 0.96 },
      ],
    },
    {
      stepH: 0.95,
      trimColor: 0x38bdf8,
      riserColor: 0x131b2c,
      rows: [
        { radius: 17.4, y: 2.35 },
        { radius: 19.5, y: 3.3 },
        { radius: 21.6, y: 4.25 },
        { radius: 23.7, y: 5.2 },
      ],
    },
    {
      stepH: 0.95,
      trimColor: 0x94a3b8,
      riserColor: 0x0f1624,
      rows: [
        { radius: 28.2, y: 8.2 },
        { radius: 30.5, y: 9.4 },
        { radius: 32.8, y: 10.6 },
        { radius: 35.1, y: 11.8 },
      ],
    },
  ];

  const wings = [
    { startDeg: -66, endDeg: -26 },
    { startDeg: -20, endDeg: 20 },
    { startDeg: 26, endDeg: 66 },
  ];

  for (const tier of platformTiers) {
    const riserMat = new THREE.MeshStandardMaterial({
      color: tier.riserColor,
      roughness: 0.78,
      metalness: 0.18,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: tier.trimColor,
      emissive: tier.trimColor,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });

    for (const row of tier.rows) {
      const innerR = row.radius - 0.92;
      const outerR = row.radius + 0.92;
      for (const wing of wings) {
        const startRad = THREE.MathUtils.degToRad(wing.startDeg - 2.2);
        const endRad = THREE.MathUtils.degToRad(wing.endDeg + 2.2);
        const shape = new THREE.Shape();
        const segs = 14;
        for (let s = 0; s <= segs; s++) {
          const a = THREE.MathUtils.lerp(startRad, endRad, s / segs);
          const px = Math.sin(a) * outerR;
          const py = Math.cos(a) * outerR;
          if (s === 0) shape.moveTo(px, py);
          else shape.lineTo(px, py);
        }
        for (let s = segs; s >= 0; s--) {
          const a = THREE.MathUtils.lerp(startRad, endRad, s / segs);
          shape.lineTo(Math.sin(a) * innerR, Math.cos(a) * innerR);
        }
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: tier.stepH, bevelEnabled: false });
        geo.rotateX(Math.PI / 2);
        disposables.push(geo);

        const riserMesh = new THREE.Mesh(geo, riserMat);
        riserMesh.position.set(0, row.y, ARC_CENTER_Z);
        root.add(riserMesh);
      }
    }

    const frontR = tier.rows[0].radius - 1.05;
    const fascia = new THREE.Mesh(
      new THREE.TorusGeometry(frontR, 0.055, 8, 64, THREE.MathUtils.degToRad(136)),
      trimMat
    );
    fascia.rotation.x = Math.PI / 2;
    fascia.rotation.z = THREE.MathUtils.degToRad(22);
    fascia.position.set(0, tier.rows[0].y + 0.05, ARC_CENTER_Z);
    root.add(fascia);
  }

  const { seatMeshes, seatsById } = addSeatMeshes(root, seats, standardSeatGeo, null, isSoftwareGl);

  return {
    root,
    seatMeshes,
    seatsById,
    presets: {
      overview: {
        position: new THREE.Vector3(21, 27, 29),
        target: new THREE.Vector3(0, 2.8, -2.5),
      },
      front: {
        position: new THREE.Vector3(0, 4.2, 6.5),
        target: new THREE.Vector3(0, 3.2, -14.5),
      },
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
