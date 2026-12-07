import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import {
  buildCrowdCluster,
  sampleEllipticalRingSlots,
  type CrowdSlot,
} from '../crowdSystem';
import { addSeatMeshes } from '../seatGeometries';
import {
  createArenaFloorTexture,
  createStageScreenTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

export function buildShowArenaScene(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  standardSeatGeo: THREE.BufferGeometry,
  event: EventItem,
  seats: SeatData[],
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  venueChoice?: VenueLocationOption,
  qualityMode: 'hd' | 'eco' = 'hd',
  presentationMode: 'crowd' | 'seats' = 'crowd'
): BuiltVenueScene {
  const ARC_CENTER_Z = -9.5;
  const isLite = isSoftwareGl || qualityMode === 'eco';
  const hemi = new THREE.HemisphereLight(0x7ca6e8, 0x070a12, 0.5);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff1dc, 0.84);
  key.position.set(22, 42, 26);
  root.add(key);

  const stageSpotL = new THREE.SpotLight(0x38bdf8, 56, 55, Math.PI / 5, 0.55, 1.4);
  stageSpotL.position.set(-10, 15, -6);
  stageSpotL.target.position.set(0, 1.4, -12.5);
  root.add(stageSpotL.target);
  root.add(stageSpotL);

  const stageSpotR = new THREE.SpotLight(0xfbbf24, 56, 55, Math.PI / 5, 0.55, 1.4);
  stageSpotR.position.set(10, 15, -6);
  stageSpotR.target.position.set(0, 1.4, -12.5);
  root.add(stageSpotR.target);
  root.add(stageSpotR);

  const stageGlow = new THREE.PointLight(0x38bdf8, 18, 32, 1.45);
  stageGlow.position.set(0, 4.5, -11);
  root.add(stageGlow);

  const floorTex = createArenaFloorTexture(maxAnisotropy);
  disposables.push(floorTex);
  const arenaFloor = new THREE.Mesh(
    new THREE.CircleGeometry(56, 72),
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
      40.5,
      38.2,
      14.2,
      48,
      1,
      true,
      THREE.MathUtils.degToRad(-72),
      THREE.MathUtils.degToRad(144)
    ),
    wallMat
  );
  outerBowl.position.set(0, 7.1, ARC_CENTER_Z);
  root.add(outerBowl);

  const upperRim = new THREE.Mesh(
    new THREE.TorusGeometry(40.5, 0.32, 10, 48, THREE.MathUtils.degToRad(144)),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
  );
  upperRim.rotation.x = Math.PI / 2;
  upperRim.rotation.z = THREE.MathUtils.degToRad(18);
  upperRim.position.set(0, 14.2, ARC_CENTER_Z);
  root.add(upperRim);

  // Stage & Catwalk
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
    emissiveIntensity: 1.05,
    roughness: 0.24,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.92,
    roughness: 0.24,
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

  const instrMat = new THREE.MeshStandardMaterial({ color: 0x090d16, metalness: 0.75, roughness: 0.25 });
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
      emissiveIntensity: 0.84,
      roughness: 0.32,
    })
  );
  backdropScreen.position.set(0, 4.8, -3.86);
  stageGroup.add(backdropScreen);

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

  const trussMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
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

  // Semicircular tiered stands + extra dense fill arcs
  const platformTiers = [
    {
      stepH: 0.36,
      trimColor: 0xf59e0b,
      riserColor: 0x161f33,
      rows: [
        { radius: 9.6, y: 0.24 },
        { radius: 10.6, y: 0.42 },
        { radius: 11.5, y: 0.6 },
        { radius: 12.5, y: 0.78 },
        { radius: 13.4, y: 0.96 },
      ],
    },
    {
      stepH: 0.95,
      trimColor: 0x38bdf8,
      riserColor: 0x131b2c,
      rows: [
        { radius: 17.4, y: 2.35 },
        { radius: 18.5, y: 2.82 },
        { radius: 19.5, y: 3.3 },
        { radius: 20.6, y: 3.78 },
        { radius: 21.6, y: 4.25 },
        { radius: 22.7, y: 4.72 },
        { radius: 23.7, y: 5.2 },
      ],
    },
    {
      stepH: 0.95,
      trimColor: 0x94a3b8,
      riserColor: 0x0f1624,
      rows: [
        { radius: 28.2, y: 8.2 },
        { radius: 29.4, y: 8.8 },
        { radius: 30.5, y: 9.4 },
        { radius: 31.7, y: 10.0 },
        { radius: 32.8, y: 10.6 },
        { radius: 34.0, y: 11.2 },
        { radius: 35.1, y: 11.8 },
        { radius: 36.4, y: 12.45 },
      ],
    },
  ];

  const wings = [
    { startDeg: -68, endDeg: -25 },
    { startDeg: -21, endDeg: 21 },
    { startDeg: 25, endDeg: 68 },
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
      const innerR = row.radius - 0.85;
      const outerR = row.radius + 0.85;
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
      new THREE.TorusGeometry(frontR, 0.055, 8, 64, THREE.MathUtils.degToRad(138)),
      trimMat
    );
    fascia.rotation.x = Math.PI / 2;
    fascia.rotation.z = THREE.MathUtils.degToRad(21);
    fascia.position.set(0, tier.rows[0].y + 0.05, ARC_CENTER_Z);
    root.add(fascia);
  }

  // Dense 3,200+ Instanced Concert Seats & Cheering Audience
  const spacing = isLite ? 0.88 : 0.64;
  const crowdSlots: CrowdSlot[] = [];
  for (const tier of platformTiers) {
    for (const row of tier.rows) {
      for (const wing of wings) {
        crowdSlots.push(
          ...sampleEllipticalRingSlots({
            radiusX: row.radius,
            radiusZ: row.radius,
            y: row.y,
            centerX: 0,
            centerZ: ARC_CENTER_Z,
            startRad: THREE.MathUtils.degToRad(wing.startDeg),
            endRad: THREE.MathUtils.degToRad(wing.endDeg),
            spacing,
            aisleEvery: isLite ? 11 : 15,
            lookAt: [0, -13.5],
            seatColorHex: 0x1e293b,
            occupancyBias: 0.04,
          })
        );
      }
    }
  }

  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: 0x1e293b,
    altSeatColor: 0x0f172a,
    teamColors: [0x38bdf8, 0xfbbf24],
    occupancy: 0.9,
    seed: 7741 + event.id.length * 29,
  });
  crowd.setPresentationMode(presentationMode);
  root.add(crowd.group);
  disposables.push(crowd);

  const { seatMeshes, seatsById } = addSeatMeshes(
    root,
    seats,
    standardSeatGeo,
    null,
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
        position: new THREE.Vector3(21, 27, 29),
        target: new THREE.Vector3(0, 2.8, -2.5),
      },
      front: {
        position: new THREE.Vector3(0, 4.2, 6.5),
        target: new THREE.Vector3(0, 3.2, -14.5),
      },
    },
    animate: (elapsedSec: number) => {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 2.2);
      cyanTrimMat.emissiveIntensity = 0.92 + wave * 0.35;
      goldTrimMat.emissiveIntensity = 0.84 + (1 - wave) * 0.3;
      beamMatCyan.opacity = 0.036 + wave * 0.02;
      beamMatGold.opacity = 0.032 + (1 - wave) * 0.018;
      stageGlow.intensity = 17 + Math.sin(elapsedSec * 1.8) * 3;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
