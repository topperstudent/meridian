import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import { buildCrowdCluster, type CrowdSlot } from '../crowdSystem';
import {
  addSeatMeshes,
  createReclinerSeatGeometry,
} from '../seatGeometries';
import {
  createCinemaCarpetTexture,
  createCinemaHeaderTexture,
  createCinemaScreenTexture,
  createExitSignTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

function getCinemaVibePalette(vibe: VenueLocationOption['vibe'] | undefined) {
  if (vibe === 'cobalt') {
    return {
      wall: 0x0d1424,
      rib: 0x16243d,
      sconce: 0x93c5fd,
      cove: 0x38bdf8,
      curtain: 0x0f2547,
      wash: 0x0284c7,
      carpetBg: '#0b1220',
      carpetWeave: 'rgba(56, 189, 248, 0.16)',
      plushColor: 0x1e3a5f,
    };
  }
  if (vibe === 'emerald') {
    return {
      wall: 0x0b1716,
      rib: 0x132b27,
      sconce: 0xfde68a,
      cove: 0x10b981,
      curtain: 0x0b3b2e,
      wash: 0x059669,
      carpetBg: '#0a1614',
      carpetWeave: 'rgba(16, 185, 129, 0.16)',
      plushColor: 0x064e3b,
    };
  }
  return {
    wall: 0x180e19,
    rib: 0x2a1423,
    sconce: 0xfde68a,
    cove: 0xfb7185,
    curtain: 0x4c0d1f,
    wash: 0xbe123c,
    carpetBg: '#160d14',
    carpetWeave: 'rgba(190, 18, 60, 0.16)',
    plushColor: 0x4c1d2e,
  };
}

export function buildCinemaScene(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  standardSeatGeo: THREE.BufferGeometry,
  event: EventItem,
  seats: SeatData[],
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  onTextureReady?: () => void,
  venueChoice?: VenueLocationOption,
  qualityMode: 'hd' | 'eco' = 'hd',
  presentationMode: 'crowd' | 'seats' = 'crowd'
): BuiltVenueScene {
  const reclinerGeo = createReclinerSeatGeometry();
  const venueStyle = venueChoice?.venueStyle ?? 'imax_classic';
  const isLuxuryDome = venueStyle === 'luxury_dome';
  const isEpiqSlope = venueStyle === 'epiq_slope';
  const isLite = isSoftwareGl || qualityMode === 'eco';

  const vibePalette = isLuxuryDome
    ? {
        wall: 0x0a0d18,
        rib: 0x1e293b,
        sconce: 0xfde68a,
        cove: 0xfbbf24,
        curtain: 0x1e1b2e,
        wash: 0xd97706,
        carpetBg: '#0b101d',
        carpetWeave: 'rgba(245, 158, 11, 0.16)',
        plushColor: 0x2a2438,
      }
    : isEpiqSlope
    ? {
        wall: 0x142642,
        rib: 0x22416e,
        sconce: 0xbae6fd,
        cove: 0x38bdf8,
        curtain: 0x0f1f38,
        wash: 0x0284c7,
        carpetBg: '#0d1522',
        carpetWeave: 'rgba(56, 189, 248, 0.18)',
        plushColor: 0x1e3a5f,
      }
    : getCinemaVibePalette(venueChoice?.vibe);

  const hemi = new THREE.HemisphereLight(0x9cb4e8, 0x16070d, isLuxuryDome ? 0.44 : 0.46);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xffe4c4, isEpiqSlope ? 0.62 : 0.56);
  key.position.set(10, 22, 16);
  root.add(key);

  const screenLight = new THREE.PointLight(
    event.screenTheme ? event.screenTheme.primary : 0xf59e0b,
    22,
    42,
    1.35
  );
  screenLight.position.set(0, 5.2, -11.2);
  root.add(screenLight);

  const auditoriumWash = new THREE.PointLight(vibePalette.wash, isLuxuryDome ? 14 : 10, 36, 1.45);
  auditoriumWash.position.set(0, 7.8, 4);
  root.add(auditoriumWash);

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

  const wallMat = new THREE.MeshStandardMaterial({
    color: vibePalette.wall,
    roughness: isEpiqSlope ? 0.68 : 0.82,
    metalness: isEpiqSlope ? 0.22 : 0.15,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: vibePalette.rib,
    roughness: 0.48,
    metalness: 0.38,
  });
  const sconceMat = new THREE.MeshStandardMaterial({
    color: vibePalette.sconce,
    emissive: isEpiqSlope ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: isLuxuryDome ? 1.15 : 0.82,
    roughness: 0.28,
  });
  const coveMat = new THREE.MeshStandardMaterial({
    color: vibePalette.cove,
    emissive: vibePalette.wash,
    emissiveIntensity: isLuxuryDome ? 0.96 : 0.68,
    roughness: 0.34,
  });

  const sideWallGeo = new THREE.BoxGeometry(0.6, 11.8, 37);
  const coveGeo = new THREE.BoxGeometry(0.18, 0.14, 36);
  const ribGeo = new THREE.BoxGeometry(0.32, 11.4, 0.45);
  const sconceGeo = new THREE.BoxGeometry(0.14, isLuxuryDome ? 3.2 : 1.6, 0.24);

  [-11.8, 11.8].forEach((sideX) => {
    const sideWall = new THREE.Mesh(sideWallGeo, wallMat);
    sideWall.position.set(sideX, 5.9, 2.2);
    root.add(sideWall);

    const coveStrip = new THREE.Mesh(coveGeo, coveMat);
    coveStrip.position.set(sideX + (sideX < 0 ? 0.36 : -0.36), 11.2, 2.2);
    root.add(coveStrip);

    for (let z = -11; z <= 16; z += isLuxuryDome ? 2.8 : 4.2) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(sideX + (sideX < 0 ? 0.38 : -0.38), 5.7, z);
      root.add(rib);

      const sconce = new THREE.Mesh(sconceGeo, sconceMat);
      sconce.position.set(sideX + (sideX < 0 ? 0.55 : -0.55), isLuxuryDome ? 5.6 : 5.2, z);
      root.add(sconce);
    }
  });

  // Luxury Concentric Chandelier Ceiling Dome (matches Reference 3)
  if (isLuxuryDome) {
    const domeBacking = new THREE.Mesh(
      new THREE.CylinderGeometry(11.4, 11.4, 0.35, 36),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.85, metalness: 0.15 })
    );
    domeBacking.position.set(0, 12.15, 1.5);
    root.add(domeBacking);

    [9.6, 7.6, 5.6, 3.6, 1.8].forEach((ringR, idx) => {
      const dropY = 11.85 - idx * 0.26;
      const ringTray = new THREE.Mesh(
        new THREE.TorusGeometry(ringR, 0.22, 8, 48),
        ribMat
      );
      ringTray.rotation.x = Math.PI / 2;
      ringTray.position.set(0, dropY + 0.08, 1.5);
      root.add(ringTray);

      const glowRing = new THREE.Mesh(
        new THREE.TorusGeometry(ringR - 0.16, 0.095, 8, 48),
        coveMat
      );
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.set(0, dropY, 1.5);
      root.add(glowRing);
    });
  } else {
    const baffleMat = new THREE.MeshStandardMaterial({
      color: isEpiqSlope ? 0x172b4a : 0x0e1018,
      roughness: 0.85,
      metalness: 0.2,
    });
    const baffleGeo = new THREE.BoxGeometry(23.2, 0.34, 0.85);
    const downlightGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.08, 8);
    for (let bz = -13.5; bz <= 10.5; bz += 4.0) {
      const baffle = new THREE.Mesh(baffleGeo, baffleMat);
      baffle.position.set(0, 11.65, bz);
      root.add(baffle);

      [-7.2, 0, 7.2].forEach((lx) => {
        const downlight = new THREE.Mesh(downlightGeo, sconceMat);
        downlight.position.set(lx, 11.44, bz);
        root.add(downlight);
      });
    }
  }

  if (isEpiqSlope) {
    const brandName = (venueChoice?.name.split('·')[0] ?? 'E-SQUARE').trim();
    const headerTex = createCinemaHeaderTexture(
      maxAnisotropy,
      brandName,
      'EPIQ',
      '#1a355b',
      '#38bdf8'
    );
    disposables.push(headerTex);
    const headerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: headerTex,
      emissive: 0xffffff,
      emissiveMap: headerTex,
      emissiveIntensity: 0.62,
      roughness: 0.32,
    });

    const rearHeader = new THREE.Mesh(new THREE.PlaneGeometry(21.4, 2.9), headerMat);
    rearHeader.position.set(0, 9.1, 20.08);
    rearHeader.rotation.y = Math.PI;
    root.add(rearHeader);

    [-11.44, 11.44].forEach((sx, idx) => {
      const sideSign = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.4), headerMat);
      sideSign.position.set(sx, 9.2, 4.5);
      sideSign.rotation.y = idx === 0 ? Math.PI / 2 : -Math.PI / 2;
      root.add(sideSign);
    });
  }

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
  const exitSignGeo = new THREE.BoxGeometry(0.9, 0.34, 0.14);
  [-10.6, 10.6].forEach((ex) => {
    const sign = new THREE.Mesh(exitSignGeo, exitMat);
    sign.position.set(ex, 1.65, -13.0);
    root.add(sign);
  });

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

  const beamMat = new THREE.MeshBasicMaterial({
    color: isEpiqSlope ? 0xbae6fd : 0xffe4b5,
    transparent: true,
    opacity: isEpiqSlope ? 0.095 : 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const projectorBeam = new THREE.Mesh(new THREE.ConeGeometry(7.2, 34, 24, 1, true), beamMat);
  projectorBeam.position.set(0, 7.0, 2.8);
  projectorBeam.lookAt(0, 4.7, -14.8);
  projectorBeam.rotateX(Math.PI / 2);
  root.add(projectorBeam);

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
    emissiveIntensity: 0.88,
    roughness: 0.34,
    side: THREE.BackSide,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 5.2, 12.6);
  root.add(screenMesh);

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
  const curtainGeo = new THREE.BoxGeometry(1.6, 9.4, 0.8);
  [-10.4, 10.4].forEach((cx) => {
    const drape = new THREE.Mesh(curtainGeo, curtainMat);
    drape.position.set(cx, 4.7, -14.3);
    root.add(drape);
  });

  const screenTopTrim = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.42, 0.6), ribMat);
  screenTopTrim.position.set(0, 9.5, -14.7);
  root.add(screenTopTrim);

  // Continuous cinema stepped terraces + warm under-step LED strips across full width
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
    color: isEpiqSlope ? 0xe0f2fe : 0xfbbf24,
    emissive: isEpiqSlope ? 0x7dd3fc : 0xf59e0b,
    emissiveIntensity: isLuxuryDome ? 1.05 : isEpiqSlope ? 0.72 : 0.58,
    roughness: 0.3,
  });
  const stepLightGeo = new THREE.BoxGeometry(0.16, 0.06, 0.65);
  const fullUnderGlowGeo = new THREE.BoxGeometry(10.2, 0.045, 0.06);

  for (const r of tierHeights) {
    const centerStep = new THREE.Mesh(new THREE.BoxGeometry(10.6, r.h, 2.15), riserMat);
    centerStep.position.set(0, r.y - r.h / 2, r.z - 0.12);
    root.add(centerStep);

    if (isLuxuryDome) {
      const underLed = new THREE.Mesh(fullUnderGlowGeo, stepLightMat);
      underLed.position.set(0, r.y - 0.04, r.z - 1.18);
      root.add(underLed);
    }

    const wingStepGeo = new THREE.BoxGeometry(6.4, r.h, 2.15);
    [-1, 1].forEach((side) => {
      const wingStep = new THREE.Mesh(wingStepGeo, riserMat);
      wingStep.position.set(side * 8.1, r.y - r.h / 2, r.z - 0.65);
      wingStep.rotation.y = side * -0.11;
      root.add(wingStep);
    });

    [-4.9, 4.9].forEach((aisleX) => {
      const strip = new THREE.Mesh(stepLightGeo, stepLightMat);
      strip.position.set(aisleX, r.y + 0.02, r.z - aisleX * aisleX * 0.011);
      root.add(strip);
    });
  }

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

  // Fill intermediate cinema sub-rows & side wing seats densely so rows look tightly packed (Reference 3)
  const crowdSlots: CrowdSlot[] = [];
  const xStep = isLite ? 0.92 : 0.72;
  const wingRanges: Array<[number, number]> = [
    [-10.1, -5.6],
    [-4.3, 4.3],
    [5.6, 10.1],
  ];
  for (let rIdx = 0; rIdx < tierHeights.length; rIdx++) {
    const r = tierHeights[rIdx];
    const zRows = rIdx < tierHeights.length - 1 ? [r.z, r.z + 1.05] : [r.z];
    for (let sub = 0; sub < zRows.length; sub++) {
      const rz = zRows[sub];
      const ry = sub === 0 ? r.y : r.y + 0.22;
      for (const [startX, endX] of wingRanges) {
        for (let x = startX; x <= endX; x += xStep) {
          const curvedZ = rz - x * x * 0.011;
          const yaw = Math.atan2(x * 0.18 - x, -14.8 - curvedZ);
          crowdSlots.push({
            x,
            y: ry,
            z: curvedZ,
            yaw,
            seatColorHex: vibePalette.plushColor,
            occupancyBias: sub === 1 ? -0.1 : 0.02,
          });
        }
      }
    }
  }

  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: vibePalette.plushColor,
    altSeatColor: 0x1e293b,
    teamColors: [0xd97706, 0x334155],
    occupancy: 0.76,
    seed: 3309 + event.id.length * 13,
  });
  crowd.setPresentationMode(presentationMode);
  root.add(crowd.group);
  disposables.push(crowd);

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
    crowdStats: {
      totalVisualSeats: crowd.totalVisualSeats + seatMeshes.length,
      totalSpectators: crowd.totalSpectators,
    },
    setPresentationMode: (mode) => crowd.setPresentationMode(mode),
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
