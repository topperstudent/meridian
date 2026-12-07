import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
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
  venueChoice?: VenueLocationOption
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

  const hemi = new THREE.HemisphereLight(0xfde68a, 0x070c16, 0.46);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ed, 0.84);
  key.position.set(16, 34, 20);
  root.add(key);

  const fill = new THREE.DirectionalLight(0x93c5fd, 0.36);
  fill.position.set(-18, 28, -16);
  root.add(fill);

  const courtPulseLight = new THREE.PointLight(0xfbbf24, 16, 34, 1.45);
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
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(82, 72), floorMat);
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
    roughness: 0.24,
    metalness: 0.14,
  });
  const court = new THREE.Mesh(new THREE.PlaneGeometry(26.4, 15.0), courtMat);
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.04;
  root.add(court);

  // Scorer's table & Courtside team benches along North sideline (inside distZ = 10.4)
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
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
  });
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

  // Overhead Arena Catwalk & 4-Sided Hanging Jumbotron Cube
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.28,
  });
  const catwalkRing = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.28, 10, 48), trussMat);
  catwalkRing.rotation.x = Math.PI / 2;
  catwalkRing.position.set(0, 14.2, 0);
  root.add(catwalkRing);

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
    new THREE.MeshStandardMaterial({
      color: 0x0b101b,
      metalness: 0.72,
      roughness: 0.3,
    })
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

  // Volumetric 4D Spotlights around the catwalk ring
  const coneMatOrange = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.042,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneMatCyan = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.042,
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

  // Tiered Bowl Risers matching generateBasketballSeats coordinates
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

  const sideSteps = [
    { distZ: 10.4, y: 0.45, depth: 2.0 },
    { distZ: 12.6, y: 1.5, depth: 2.1 },
    { distZ: 14.7, y: 2.55, depth: 2.1 },
    { distZ: 17.8, y: 4.5, depth: 2.2 },
    { distZ: 20.0, y: 5.7, depth: 2.2 },
  ];
  const sideStepGeos = sideSteps.map(
    (step) => new THREE.BoxGeometry(27.8, step.y, step.depth)
  );
  const backWallGeo = new THREE.BoxGeometry(28.6, 7.8, 0.65);
  const sideFasciaGeo = new THREE.BoxGeometry(27.8, 0.16, 0.16);

  [-1, 1].forEach((sz) => {
    sideSteps.forEach((step, idx) => {
      const riser = new THREE.Mesh(sideStepGeos[idx], standMat);
      riser.position.set(0, step.y / 2, sz * step.distZ);
      root.add(riser);
    });

    const backWall = new THREE.Mesh(backWallGeo, standMat);
    backWall.position.set(0, 3.9, sz * 21.5);
    root.add(backWall);

    const fascia = new THREE.Mesh(sideFasciaGeo, fasciaMat);
    fascia.position.set(0, 3.65, sz * 16.65);
    root.add(fascia);
  });

  const baseSteps = [
    { distX: 16.0, y: 0.45, depth: 2.0 },
    { distX: 18.2, y: 1.5, depth: 2.1 },
    { distX: 20.3, y: 2.55, depth: 2.1 },
    { distX: 23.4, y: 4.5, depth: 2.2 },
  ];
  const baseStepGeos = baseSteps.map(
    (step) => new THREE.BoxGeometry(step.depth, step.y, 17.6)
  );
  const endWallGeo = new THREE.BoxGeometry(0.65, 6.8, 18.4);
  const baseFasciaGeo = new THREE.BoxGeometry(0.16, 0.16, 17.6);

  [-1, 1].forEach((sx) => {
    baseSteps.forEach((step, idx) => {
      const riser = new THREE.Mesh(baseStepGeos[idx], standMat);
      riser.position.set(sx * step.distX, step.y / 2, 0);
      root.add(riser);
    });

    const endWall = new THREE.Mesh(endWallGeo, standMat);
    endWall.position.set(sx * 24.9, 3.4, 0);
    root.add(endWall);

    const fascia = new THREE.Mesh(baseFasciaGeo, fasciaMat);
    fascia.position.set(sx * 22.25, 3.65, 0);
    root.add(fascia);
  });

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
    presets: {
      overview: {
        position: new THREE.Vector3(20, 21, 26),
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
