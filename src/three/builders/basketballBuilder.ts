import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import {
  buildCrowdCluster,
  sampleEllipticalRingSlots,
  sampleLineSlots,
  type CrowdSlot,
} from '../crowdSystem';
import { addSeatMeshes } from '../seatGeometries';
import {
  createArenaFloorTexture,
  createBasketballCourtTexture,
  createGoalNetTexture,
  createLedBoardTexture,
  createMatchScoreboardTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

export function buildBasketballScene(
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
  const match = event.matchMeta ?? {
    competition: 'PRO HARDWOOD SERIES',
    homeTeam: 'Home Five',
    awayTeam: 'Away Five',
    homeShort: 'HOME',
    awayShort: 'AWAY',
    homeColor: '#0284c7',
    awayColor: '#ea580c',
  };
  const arenaName = venueChoice?.name ?? event.venueName;
  const arenaArea = venueChoice?.areaTag ?? event.city;
  const isLite = isSoftwareGl || qualityMode === 'eco';

  const hemi = new THREE.HemisphereLight(0xfde68a, 0x070c16, 0.54);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ed, 0.94);
  key.position.set(16, 34, 20);
  root.add(key);

  const fill = new THREE.DirectionalLight(0x93c5fd, 0.42);
  fill.position.set(-18, 28, -16);
  root.add(fill);

  const courtPulseLight = new THREE.PointLight(0xfbbf24, 18, 36, 1.45);
  courtPulseLight.position.set(0, 8.8, 0);
  root.add(courtPulseLight);

  // Arena outer floor
  const floorTex = createArenaFloorTexture(maxAnisotropy);
  disposables.push(floorTex);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.58,
    metalness: 0.22,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(86, 76), floorMat);
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Glossy maple hardwood court
  const courtTex = createBasketballCourtTexture(
    maxAnisotropy,
    match.homeColor,
    match.awayColor,
    arenaName
  );
  disposables.push(courtTex);
  const courtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: courtTex,
    roughness: 0.22,
    metalness: 0.16,
  });
  const court = new THREE.Mesh(new THREE.PlaneGeometry(26.4, 15.0), courtMat);
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.04;
  root.add(court);

  // Scorer's table & Courtside team benches along North sideline
  const benchMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.55,
  });
  const scorerTable = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.78, 0.85),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xea580c,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    })
  );
  scorerTable.position.set(0, 0.39, -8.35);
  root.add(scorerTable);

  const benchGeo = new THREE.BoxGeometry(4.8, 0.56, 0.82);
  const stripGeo = new THREE.BoxGeometry(4.8, 0.12, 0.14);
  [-6.8, 6.8].forEach((bx, idx) => {
    const teamBench = new THREE.Mesh(benchGeo, benchMat);
    teamBench.position.set(bx, 0.28, -8.35);
    root.add(teamBench);

    const teamStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshStandardMaterial({
        color: idx === 0 ? match.homeColor : match.awayColor,
        emissive: idx === 0 ? match.homeColor : match.awayColor,
        emissiveIntensity: 0.65,
      })
    );
    teamStrip.position.set(bx, 0.6, -7.95);
    root.add(teamStrip);
  });

  // LED Courtside Ribbon Boards
  const ledTex = createLedBoardTexture(
    maxAnisotropy,
    `${match.homeTeam.toUpperCase()}  vs  ${match.awayTeam.toUpperCase()}  ·  ${arenaName.toUpperCase()}`,
    match.homeColor,
    match.awayColor
  );
  disposables.push(ledTex);
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ledTex,
    emissive: 0xffffff,
    emissiveMap: ledTex,
    emissiveIntensity: 0.78,
    roughness: 0.26,
  });

  const zRibbonGeo = new THREE.BoxGeometry(24.8, 0.66, 0.18);
  const xRibbonGeo = new THREE.BoxGeometry(0.18, 0.66, 15.8);
  [-9.25, 9.25].forEach((zRibbon) => {
    const board = new THREE.Mesh(zRibbonGeo, ledMat);
    board.position.set(0, 0.34, zRibbon);
    root.add(board);
  });
  [-14.85, 14.85].forEach((xRibbon) => {
    const board = new THREE.Mesh(xRibbonGeo, ledMat);
    board.position.set(xRibbon, 0.34, 0);
    root.add(board);
  });

  // Basketball Stanchions, Glass Backboards, Orange Rims, Nets & Shot Clocks
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.28,
  });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.42,
    roughness: 0.1,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const frameBorderMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.35,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.4,
    metalness: 0.55,
    roughness: 0.28,
  });
  const netTex = createGoalNetTexture(maxAnisotropy);
  disposables.push(netTex);
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shotClockMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    emissive: 0xf97316,
    emissiveIntensity: 0.42,
  });

  const basePadGeo = new THREE.BoxGeometry(1.15, 0.95, 1.0);
  const uprightGeo = new THREE.BoxGeometry(0.32, 3.25, 0.32);
  const boomGeo = new THREE.BoxGeometry(1.9, 0.24, 0.24);
  const backboardGeo = new THREE.BoxGeometry(0.08, 1.25, 1.95);
  const frameGeo = new THREE.BoxGeometry(0.1, 0.06, 2.0);
  const rimGeo = new THREE.TorusGeometry(0.28, 0.032, 10, 24);
  const netGeo = new THREE.CylinderGeometry(0.26, 0.16, 0.46, 14, 1, true);
  const shotClockGeo = new THREE.BoxGeometry(0.34, 0.38, 0.56);

  [-1, 1].forEach((signX) => {
    const baseX = signX * 14.0;
    const boardX = signX * 12.15;
    const rimX = signX * 11.68;

    const basePad = new THREE.Mesh(basePadGeo, padMat);
    basePad.position.set(baseX, 0.48, 0);
    root.add(basePad);

    const upright = new THREE.Mesh(uprightGeo, stanchionMat);
    upright.position.set(baseX, 2.05, 0);
    root.add(upright);

    const boom = new THREE.Mesh(boomGeo, stanchionMat);
    boom.position.set((baseX + boardX) / 2, 3.35, 0);
    root.add(boom);

    const backboard = new THREE.Mesh(backboardGeo, glassMat);
    backboard.position.set(boardX, 3.22, 0);
    root.add(backboard);

    const topFrame = new THREE.Mesh(frameGeo, frameBorderMat);
    topFrame.position.set(boardX, 3.85, 0);
    root.add(topFrame);

    const bottomFrame = new THREE.Mesh(frameGeo, frameBorderMat);
    bottomFrame.position.set(boardX, 2.59, 0);
    root.add(bottomFrame);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(rimX, 2.86, 0);
    root.add(rim);

    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(rimX, 2.61, 0);
    root.add(net);

    const shotClock = new THREE.Mesh(shotClockGeo, shotClockMat);
    shotClock.position.set(boardX, 4.18, 0);
    root.add(shotClock);
  });

  // Enclosed Indoor Arena Roof Structural Trusses & Catwalk Ring
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.82,
    roughness: 0.28,
  });
  const roofShellMat = new THREE.MeshStandardMaterial({
    color: 0x0b1120,
    roughness: 0.88,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });

  const roofRim = new THREE.Mesh(new THREE.RingGeometry(15.2, 31.5, 48), roofShellMat);
  roofRim.rotation.x = -Math.PI / 2;
  roofRim.scale.set(1.15, 0.92, 1);
  roofRim.position.set(0, 14.8, 0);
  root.add(roofRim);

  for (let gx = -20; gx <= 20; gx += 8) {
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 44), trussMat);
    truss.position.set(gx, 14.5, 0);
    root.add(truss);
  }
  for (let gz = -16; gz <= 16; gz += 8) {
    const crossTruss = new THREE.Mesh(new THREE.BoxGeometry(52, 0.42, 0.28), trussMat);
    crossTruss.position.set(0, 14.5, gz);
    root.add(crossTruss);
  }

  const catwalkRing = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.28, 10, 48), trussMat);
  catwalkRing.rotation.x = Math.PI / 2;
  catwalkRing.position.set(0, 14.2, 0);
  root.add(catwalkRing);

  // Hanging 4-Sided Jumbotron Cube
  const scoreboardTex = createMatchScoreboardTexture(maxAnisotropy, {
    competition: match.competition,
    homeShort: match.homeShort,
    awayShort: match.awayShort,
    homeColor: match.homeColor,
    awayColor: match.awayColor,
    kickoff: event.showtimes[0] ?? '19:30',
    groundLine: `${arenaName.toUpperCase()} · ${arenaArea.toUpperCase()}`,
  });
  disposables.push(scoreboardTex);

  const jumbotronCore = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 3.6, 6.8),
    new THREE.MeshStandardMaterial({ color: 0x0b101b, metalness: 0.72, roughness: 0.3 })
  );
  jumbotronCore.position.set(0, 10.6, 0);
  root.add(jumbotronCore);

  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: scoreboardTex,
    emissive: 0xffffff,
    emissiveMap: scoreboardTex,
    emissiveIntensity: 0.82,
    roughness: 0.28,
  });
  const screenSides: Array<{ pos: [number, number, number]; rotY: number }> = [
    { pos: [0, 10.6, 3.44], rotY: 0 },
    { pos: [0, 10.6, -3.44], rotY: Math.PI },
    { pos: [3.44, 10.6, 0], rotY: Math.PI / 2 },
    { pos: [-3.44, 10.6, 0], rotY: -Math.PI / 2 },
  ];
  const screenFaceGeo = new THREE.PlaneGeometry(6.2, 3.1);
  for (const s of screenSides) {
    const face = new THREE.Mesh(screenFaceGeo, screenMat);
    face.position.set(...s.pos);
    face.rotation.y = s.rotY;
    root.add(face);
  }

  const jumbotronHaloMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.95,
    roughness: 0.24,
  });
  const haloGeo = new THREE.TorusGeometry(4.95, 0.1, 8, 36);
  [8.7, 12.5].forEach((hy) => {
    const halo = new THREE.Mesh(haloGeo, jumbotronHaloMat);
    halo.rotation.x = Math.PI / 2;
    halo.rotation.z = Math.PI / 4;
    halo.position.set(0, hy, 0);
    root.add(halo);
  });

  const cableGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6);
  [-2.6, 2.6].forEach((cx) => {
    [-2.6, 2.6].forEach((cz) => {
      const cable = new THREE.Mesh(cableGeo, trussMat);
      cable.position.set(cx, 13.3, cz);
      root.add(cable);
    });
  });

  // Volumetric 4D Spotlights
  const coneMatOrange = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.04,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneMatCyan = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.04,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const spotConeGeo = new THREE.ConeGeometry(4.4, 16, 16, 1, true);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sx = Math.cos(a) * 10.3;
    const sz = Math.sin(a) * 10.3;
    const cone = new THREE.Mesh(
      spotConeGeo,
      i % 2 === 0 ? coneMatOrange : coneMatCyan
    );
    cone.position.set(sx * 0.56, 7.6, sz * 0.56);
    cone.lookAt(0, 0.1, 0);
    cone.rotateX(Math.PI / 2);
    root.add(cone);
  }

  // Dense Compact Indoor Bowl Risers + Corner Wedges + Upper Gallery
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x131b2e,
    roughness: 0.78,
    metalness: 0.2,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  const vomitoryMat = new THREE.MeshStandardMaterial({ color: 0x05080f, roughness: 0.92 });

  const sideSteps = [
    { distZ: 10.4, y: 0.45, depth: 2.0 },
    { distZ: 11.5, y: 0.98, depth: 1.4 },
    { distZ: 12.6, y: 1.5, depth: 1.9 },
    { distZ: 13.7, y: 2.02, depth: 1.4 },
    { distZ: 14.7, y: 2.55, depth: 1.9 },
    { distZ: 16.5, y: 3.7, depth: 1.6 },
    { distZ: 17.8, y: 4.5, depth: 2.0 },
    { distZ: 19.0, y: 5.1, depth: 1.5 },
    { distZ: 20.0, y: 5.7, depth: 2.0 },
    { distZ: 21.1, y: 6.35, depth: 1.8 },
  ];
  const sideStepGeos = sideSteps.map(
    (step) => new THREE.BoxGeometry(31.6, step.y, step.depth)
  );
  const backWallGeo = new THREE.BoxGeometry(33.2, 14.8, 0.75);
  const sideFasciaGeo = new THREE.BoxGeometry(31.6, 0.18, 0.16);

  [-1, 1].forEach((sz) => {
    sideSteps.forEach((step, idx) => {
      const riser = new THREE.Mesh(sideStepGeos[idx], standMat);
      riser.position.set(0, step.y / 2, sz * step.distZ);
      root.add(riser);
    });

    const backWall = new THREE.Mesh(backWallGeo, standMat);
    backWall.position.set(0, 7.4, sz * 22.4);
    root.add(backWall);

    const fascia = new THREE.Mesh(sideFasciaGeo, fasciaMat);
    fascia.position.set(0, 3.65, sz * 16.65);
    root.add(fascia);

    [-10, 0, 10].forEach((vx) => {
      const portal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.35, 0.8), vomitoryMat);
      portal.position.set(vx, 3.9, sz * 16.2);
      root.add(portal);
    });
  });

  const baseSteps = [
    { distX: 16.0, y: 0.45, depth: 2.0 },
    { distX: 17.1, y: 0.98, depth: 1.4 },
    { distX: 18.2, y: 1.5, depth: 1.9 },
    { distX: 19.3, y: 2.02, depth: 1.4 },
    { distX: 20.3, y: 2.55, depth: 1.9 },
    { distX: 22.0, y: 3.7, depth: 1.6 },
    { distX: 23.4, y: 4.5, depth: 2.0 },
    { distX: 24.6, y: 5.15, depth: 1.8 },
  ];
  const baseStepGeos = baseSteps.map(
    (step) => new THREE.BoxGeometry(step.depth, step.y, 20.8)
  );
  const endWallGeo = new THREE.BoxGeometry(0.75, 14.8, 22.4);
  const baseFasciaGeo = new THREE.BoxGeometry(0.16, 0.18, 20.8);

  [-1, 1].forEach((sx) => {
    baseSteps.forEach((step, idx) => {
      const riser = new THREE.Mesh(baseStepGeos[idx], standMat);
      riser.position.set(sx * step.distX, step.y / 2, 0);
      root.add(riser);
    });

    const endWall = new THREE.Mesh(endWallGeo, standMat);
    endWall.position.set(sx * 25.8, 7.4, 0);
    root.add(endWall);

    const fascia = new THREE.Mesh(baseFasciaGeo, fasciaMat);
    fascia.position.set(sx * 22.25, 3.65, 0);
    root.add(fascia);
  });

  // Corner bowl connectors for enclosed basketball arena cauldron
  [
    [18.8, 12.8, Math.PI * 0.25],
    [-18.8, 12.8, -Math.PI * 0.25],
    [18.8, -12.8, Math.PI * 0.75],
    [-18.8, -12.8, -Math.PI * 0.75],
  ].forEach(([cx, cz, rot]) => {
    const cornerSlab = new THREE.Mesh(new THREE.BoxGeometry(8.8, 5.2, 8.2), standMat);
    cornerSlab.position.set(cx, 2.6, cz);
    cornerSlab.rotation.y = rot;
    root.add(cornerSlab);
  });

  // Dense 3,200+ Instanced Arena Shell Seats & Cheering Spectators
  const spacing = isLite ? 0.88 : 0.64;
  const crowdSlots: CrowdSlot[] = [];

  [-1, 1].forEach((sz) => {
    for (const step of sideSteps) {
      crowdSlots.push(
        ...sampleLineSlots({
          x0: -15.2,
          x1: 15.2,
          z0: sz * step.distZ,
          z1: sz * step.distZ,
          y: step.y,
          spacing,
          aisleEvery: isLite ? 10 : 14,
          seatColorHex: 0x1e3a5f,
          occupancyBias: step.distZ > 15 ? 0.04 : 0.01,
        })
      );
    }
  });

  [-1, 1].forEach((sx) => {
    for (const step of baseSteps) {
      crowdSlots.push(
        ...sampleLineSlots({
          x0: sx * step.distX,
          x1: sx * step.distX,
          z0: -9.8,
          z1: 9.8,
          y: step.y,
          spacing,
          aisleEvery: isLite ? 9 : 12,
          seatColorHex: 0x1e3a5f,
          occupancyBias: step.distX > 20 ? 0.04 : 0,
        })
      );
    }
  });

  const cornerAngles: Array<[number, number]> = [
    [0.14, 0.58],
    [Math.PI * 0.5 + 0.14, Math.PI * 0.5 + 0.58],
    [Math.PI + 0.14, Math.PI + 0.58],
    [Math.PI * 1.5 + 0.14, Math.PI * 1.5 + 0.58],
  ];
  for (let rIdx = 0; rIdx < 6; rIdx++) {
    for (const [startA, endA] of cornerAngles) {
      crowdSlots.push(
        ...sampleEllipticalRingSlots({
          radiusX: 19.6 + rIdx * 1.15,
          radiusZ: 14.0 + rIdx * 1.05,
          y: 1.2 + rIdx * 0.68,
          startRad: startA,
          endRad: endA,
          spacing: spacing * 1.05,
          aisleEvery: 12,
          seatColorHex: 0x264b77,
          occupancyBias: 0.04,
        })
      );
    }
  }

  const homeColorHex = new THREE.Color(match.homeColor).getHex();
  const awayColorHex = new THREE.Color(match.awayColor).getHex();
  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: 0x1e3a5f,
    altSeatColor: 0x0f172a,
    teamColors: [homeColorHex, awayColorHex],
    occupancy: 0.89,
    seed: 5511 + event.id.length * 19,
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
        position: new THREE.Vector3(19, 19.5, 25),
        target: new THREE.Vector3(0, 1.4, 0),
      },
      front: {
        position: new THREE.Vector3(0, 3.6, 11.2),
        target: new THREE.Vector3(0, 1.4, 0),
      },
    },
    animate: (elapsedSec: number) => {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 2.1);
      fasciaMat.emissiveIntensity = 0.42 + wave * 0.28;
      jumbotronHaloMat.emissiveIntensity = 0.85 + Math.sin(elapsedSec * 2.8) * 0.28;
      courtPulseLight.intensity = 15 + Math.sin(elapsedSec * 1.7) * 2.5;
      coneMatOrange.opacity = 0.025 + wave * 0.016;
      coneMatCyan.opacity = 0.04 - wave * 0.015;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
