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
  createBadmintonCourtTexture,
  createGoalNetTexture,
  createKabaddiMatTexture,
  createLedBoardTexture,
  createMatchScoreboardTexture,
  createTennisCourtTexture,
  createVolleyballCourtTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

type CourtSportType = 'tennis' | 'badminton' | 'volleyball' | 'kabaddi';

export function buildCourtSportScene(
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
  const sport = event.venueType as CourtSportType;
  const isOutdoor = sport === 'tennis';
  const isLite = isSoftwareGl || qualityMode === 'eco';
  const arenaName = venueChoice?.name ?? event.venueName;
  const arenaArea = venueChoice?.areaTag ?? event.city;

  const match = event.matchMeta ?? {
    competition:
      sport === 'tennis'
        ? 'GRAND SLAM OPEN'
        : sport === 'badminton'
        ? 'BWF SUPER SERIES'
        : sport === 'volleyball'
        ? 'PRO VOLLEYBALL LEAGUE'
        : 'PRO KABADDI LEAGUE',
    homeTeam: 'Home',
    awayTeam: 'Challenger',
    homeShort: 'HOM',
    awayShort: 'AWY',
    homeColor: '#0284c7',
    awayColor: '#e11d48',
  };

  // Lighting tuned per sport (open-air center court vs crisp indoor court)
  const hemi = new THREE.HemisphereLight(
    isOutdoor ? 0xbae6fd : 0xfef3c7,
    0x090d16,
    isOutdoor ? 0.64 : 0.56
  );
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfffbeb, isOutdoor ? 1.05 : 0.94);
  key.position.set(16, 36, 20);
  root.add(key);

  const fill = new THREE.DirectionalLight(0x93c5fd, 0.44);
  fill.position.set(-18, 28, -16);
  root.add(fill);

  const accentColorHex =
    sport === 'tennis'
      ? 0x38bdf8
      : sport === 'badminton'
      ? 0x10b981
      : sport === 'volleyball'
      ? 0xf97316
      : 0xef4444;

  const centerLight = new THREE.PointLight(accentColorHex, 14, 34, 1.4);
  centerLight.position.set(0, 9.2, 0);
  root.add(centerLight);

  // Arena outer deck
  const floorTex = createArenaFloorTexture(maxAnisotropy);
  disposables.push(floorTex);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(82, 72),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.65,
      metalness: 0.16,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Sport-specific court / mat surface
  const courtTex =
    sport === 'tennis'
      ? createTennisCourtTexture(
          maxAnisotropy,
          venueChoice?.vibe === 'crimson'
            ? 'clay'
            : venueChoice?.vibe === 'emerald'
            ? 'grass'
            : 'hard_blue',
          arenaName
        )
      : sport === 'badminton'
      ? createBadmintonCourtTexture(maxAnisotropy, arenaName)
      : sport === 'volleyball'
      ? createVolleyballCourtTexture(maxAnisotropy, match.homeColor, '#ea580c')
      : createKabaddiMatTexture(maxAnisotropy, match.homeColor, match.awayColor, arenaName);
  disposables.push(courtTex);

  const courtW = sport === 'tennis' ? 27.6 : 24.4;
  const courtD = sport === 'tennis' ? 15.2 : 14.0;
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(courtW, courtD),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: courtTex,
      roughness: sport === 'kabaddi' ? 0.55 : 0.34,
      metalness: 0.08,
    })
  );
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.04;
  root.add(court);

  // Net & Posts for Tennis, Badminton, Volleyball; Referee Chair & Team Dugouts for all
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.72,
    roughness: 0.25,
  });
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
  });
  const chairMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.3,
  });

  if (sport === 'tennis' || sport === 'badminton' || sport === 'volleyball') {
    const netTex = createGoalNetTexture(maxAnisotropy);
    disposables.push(netTex);
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const netSpanZ = sport === 'tennis' ? 11.4 : sport === 'badminton' ? 8.6 : 10.2;
    const netH = sport === 'tennis' ? 0.92 : sport === 'badminton' ? 0.9 : 1.05;
    const netBaseY = sport === 'tennis' ? 0.04 : sport === 'badminton' ? 0.72 : 1.25;
    const postH = netBaseY + netH;

    [-netSpanZ / 2 - 0.35, netSpanZ / 2 + 0.35].forEach((pz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, postH, 8), postMat);
      post.position.set(0, postH / 2 + 0.02, pz);
      root.add(post);
    });

    const netPlane = new THREE.Mesh(new THREE.PlaneGeometry(netSpanZ, netH), netMat);
    netPlane.rotation.y = Math.PI / 2;
    netPlane.position.set(0, netBaseY + netH / 2, 0);
    root.add(netPlane);

    const topTape = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, netSpanZ + 0.1), tapeMat);
    topTape.position.set(0, netBaseY + netH, 0);
    root.add(topTape);

    if (sport === 'volleyball') {
      const antennaMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 });
      [-netSpanZ / 2 + 0.25, netSpanZ / 2 - 0.25].forEach((az) => {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), antennaMat);
        ant.position.set(0, netBaseY + netH + 0.38, az);
        root.add(ant);
      });
    }

    // Elevated Umpire / Referee Stand
    const chairPole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.95, 0.5), chairMat);
    chairPole.position.set(0, 0.98, -netSpanZ / 2 - 1.15);
    root.add(chairPole);
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.52), tapeMat);
    chairSeat.position.set(0, 2.02, -netSpanZ / 2 - 1.15);
    root.add(chairSeat);
  } else {
    // Kabaddi Raid Timer Podium & Team Benches
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.72, 0.75),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0xef4444,
        emissiveIntensity: 0.45,
      })
    );
    podium.position.set(0, 0.36, -8.1);
    root.add(podium);
  }

  // Perimeter LED Advertising Boards
  const ledTex = createLedBoardTexture(
    maxAnisotropy,
    `${match.homeTeam.toUpperCase()}  vs  ${match.awayTeam.toUpperCase()}  ·  ${arenaName.toUpperCase()}`,
    match.homeColor,
    match.awayColor
  );
  disposables.push(ledTex);
  const adMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ledTex,
    emissive: 0xffffff,
    emissiveMap: ledTex,
    emissiveIntensity: 0.74,
    roughness: 0.28,
  });
  [-9.15, 9.15].forEach((zAd) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.62, 0.16), adMat);
    b.position.set(0, 0.32, zAd);
    root.add(b);
  });
  [-14.6, 14.6].forEach((xAd) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 15.2), adMat);
    b.position.set(xAd, 0.32, 0);
    root.add(b);
  });

  // Overhead Scoreboard & Roof Rig
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.28,
  });
  const scoreboardTex = createMatchScoreboardTexture(maxAnisotropy, {
    competition: match.competition,
    homeShort: match.homeShort,
    awayShort: match.awayShort,
    homeColor: match.homeColor,
    awayColor: match.awayColor,
    kickoff: event.showtimes[0] ?? '19:00',
    groundLine: `${arenaName.toUpperCase()} · ${arenaArea.toUpperCase()}`,
  });
  disposables.push(scoreboardTex);

  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: scoreboardTex,
    emissive: 0xffffff,
    emissiveMap: scoreboardTex,
    emissiveIntensity: 0.82,
    roughness: 0.28,
  });

  if (isOutdoor) {
    // Open-air Tennis Stadium Floodlight Ring & Scoreboard
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(23.5, 0.26, 8, 56),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f2fe,
        emissiveIntensity: 1.45,
      })
    );
    halo.rotation.x = Math.PI / 2;
    halo.scale.set(1.14, 0.9, 1);
    halo.position.y = 10.2;
    root.add(halo);

    const roofCanopy = new THREE.Mesh(
      new THREE.RingGeometry(21.5, 29.5, 56),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.34,
        side: THREE.DoubleSide,
      })
    );
    roofCanopy.rotation.x = -Math.PI / 2;
    roofCanopy.scale.set(1.14, 0.9, 1);
    roofCanopy.position.y = 10.4;
    root.add(roofCanopy);

    const endBoard = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 4.4), screenMat);
    endBoard.position.set(0, 10.2, -23.5);
    root.add(endBoard);
  } else {
    // Enclosed Indoor Arena Truss Grid + 4-sided Hanging Scoreboard Cube
    for (let gx = -18; gx <= 18; gx += 9) {
      const tBeam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.44, 40), trussMat);
      tBeam.position.set(gx, 13.8, 0);
      root.add(tBeam);
    }
    const jCore = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 3.0, 5.6),
      new THREE.MeshStandardMaterial({ color: 0x0b101b, metalness: 0.72, roughness: 0.3 })
    );
    jCore.position.set(0, 10.4, 0);
    root.add(jCore);

    const faceGeo = new THREE.PlaneGeometry(5.1, 2.55);
    [
      { pos: [0, 10.4, 2.83] as [number, number, number], rotY: 0 },
      { pos: [0, 10.4, -2.83] as [number, number, number], rotY: Math.PI },
      { pos: [2.83, 10.4, 0] as [number, number, number], rotY: Math.PI / 2 },
      { pos: [-2.83, 10.4, 0] as [number, number, number], rotY: -Math.PI / 2 },
    ].forEach((s) => {
      const f = new THREE.Mesh(faceGeo, screenMat);
      f.position.set(...s.pos);
      f.rotation.y = s.rotY;
      root.add(f);
    });
  }

  // Tiered Bowl Risers matching generateCourtSeats coordinates
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x131b2e,
    roughness: 0.78,
    metalness: 0.2,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: accentColorHex,
    emissive: accentColorHex,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  const sideSteps = [
    { distZ: 10.4, y: 0.45, depth: 1.9 },
    { distZ: 12.6, y: 1.5, depth: 2.0 },
    { distZ: 14.7, y: 2.55, depth: 2.0 },
    { distZ: 17.8, y: 4.5, depth: 2.1 },
    { distZ: 20.0, y: 5.7, depth: 2.1 },
  ];
  const baseSteps = [
    { distX: 16.0, y: 0.45, depth: 1.9 },
    { distX: 18.2, y: 1.5, depth: 2.0 },
    { distX: 20.3, y: 2.55, depth: 2.0 },
    { distX: 23.4, y: 4.5, depth: 2.1 },
  ];

  [-1, 1].forEach((sz) => {
    sideSteps.forEach((step) => {
      const riser = new THREE.Mesh(new THREE.BoxGeometry(30.4, step.y, step.depth), standMat);
      riser.position.set(0, step.y / 2, sz * step.distZ);
      root.add(riser);
    });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(31.8, 9.6, 0.65), standMat);
    wall.position.set(0, 4.8, sz * 21.8);
    root.add(wall);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(30.4, 0.16, 0.16), fasciaMat);
    fascia.position.set(0, 3.65, sz * 16.4);
    root.add(fascia);
  });

  [-1, 1].forEach((sx) => {
    baseSteps.forEach((step) => {
      const riser = new THREE.Mesh(new THREE.BoxGeometry(step.depth, step.y, 19.6), standMat);
      riser.position.set(sx * step.distX, step.y / 2, 0);
      root.add(riser);
    });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.6, 21.2), standMat);
    wall.position.set(sx * 25.1, 4.8, 0);
    root.add(wall);
  });

  // Corner bowl connectors
  [
    [18.5, 12.6, Math.PI * 0.25],
    [-18.5, 12.6, -Math.PI * 0.25],
    [18.5, -12.6, Math.PI * 0.75],
    [-18.5, -12.6, -Math.PI * 0.75],
  ].forEach(([cx, cz, rot]) => {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.8, 7.6), standMat);
    corner.position.set(cx, 2.4, cz);
    corner.rotation.y = rot;
    root.add(corner);
  });

  // Populate 2,600+ tightly-packed shell seats & spectators around the court
  const spacing = isLite ? 0.92 : 0.66;
  const crowdSlots: CrowdSlot[] = [];
  const courtSeatHex =
    sport === 'tennis'
      ? 0x155e75
      : sport === 'badminton'
      ? 0x065f46
      : sport === 'volleyball'
      ? 0x1e3a8a
      : 0x7f1d1d;

  [-1, 1].forEach((sz) => {
    for (let z = 10.4; z <= 20.4; z += 1.05) {
      const y = 0.45 + ((z - 10.4) / 9.6) * 5.25;
      crowdSlots.push(
        ...sampleLineSlots({
          x0: -14.8,
          x1: 14.8,
          z0: sz * z,
          z1: sz * z,
          y,
          spacing,
          aisleEvery: isLite ? 10 : 14,
          seatColorHex: courtSeatHex,
        })
      );
    }
  });

  [-1, 1].forEach((sx) => {
    for (let x = 16.0; x <= 23.8; x += 1.05) {
      const y = 0.45 + ((x - 16.0) / 7.4) * 4.05;
      crowdSlots.push(
        ...sampleLineSlots({
          x0: sx * x,
          x1: sx * x,
          z0: -9.4,
          z1: 9.4,
          y,
          spacing,
          aisleEvery: isLite ? 9 : 12,
          seatColorHex: courtSeatHex,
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
  for (let rIdx = 0; rIdx < 5; rIdx++) {
    for (const [startA, endA] of cornerAngles) {
      crowdSlots.push(
        ...sampleEllipticalRingSlots({
          radiusX: 19.2 + rIdx * 1.15,
          radiusZ: 13.8 + rIdx * 1.02,
          y: 1.15 + rIdx * 0.68,
          startRad: startA,
          endRad: endA,
          spacing: spacing * 1.05,
          aisleEvery: 12,
          seatColorHex: courtSeatHex,
        })
      );
    }
  }

  const homeColorHex = new THREE.Color(match.homeColor).getHex();
  const awayColorHex = new THREE.Color(match.awayColor).getHex();
  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: courtSeatHex,
    altSeatColor: 0x0f172a,
    teamColors: [homeColorHex, awayColorHex],
    occupancy: 0.88,
    seed: 6201 + sport.length * 41,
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
        target: new THREE.Vector3(0, 1.2, 0),
      },
      front: {
        position: new THREE.Vector3(0, 3.8, 11.2),
        target: new THREE.Vector3(0, 0.8, 0),
      },
    },
    animate: (elapsedSec: number) => {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 2.0);
      fasciaMat.emissiveIntensity = 0.45 + wave * 0.25;
      centerLight.intensity = 13 + Math.sin(elapsedSec * 1.6) * 2.2;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
