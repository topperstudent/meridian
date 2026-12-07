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
  createFootballPitchTexture,
  createGoalNetTexture,
  createLedBoardTexture,
  createMatchScoreboardTexture,
  createStadiumApronTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

function getTurfStripes(vibe: VenueLocationOption['vibe'] | undefined) {
  if (vibe === 'emerald') return { dark: '#14532d', light: '#166534' };
  if (vibe === 'crimson') return { dark: '#155e3b', light: '#1a7a4a' };
  return { dark: '#14532d', light: '#15803d' };
}

export function buildFootballScene(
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
  const turfStripes = getTurfStripes(venueChoice?.vibe);
  const venueStyle = venueChoice?.venueStyle ?? 'bowl_night';
  const isBoxStadium = venueStyle === 'box_stadium';
  const isLite = isSoftwareGl || qualityMode === 'eco';

  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x07120e, 0.52);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ed, 0.96);
  key.position.set(22, 40, 24);
  root.add(key);

  const pitchFill = new THREE.DirectionalLight(0xdbeafe, 0.44);
  pitchFill.position.set(-22, 34, -20);
  root.add(pitchFill);

  const apronTex = createStadiumApronTexture(
    maxAnisotropy,
    venueChoice?.vibe === 'crimson'
      ? 'rgba(244, 63, 94, 0.16)'
      : 'rgba(56, 189, 248, 0.14)'
  );
  disposables.push(apronTex);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: apronTex,
    roughness: 0.86,
    metalness: 0.1,
  });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(116, 100), apronMat);
  apron.rotation.x = -Math.PI / 2;
  root.add(apron);

  // Outer night city urban ground halo (matches aerial night stadium references)
  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(36, 58, 48),
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.92,
      metalness: 0.08,
    })
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.scale.set(1.18, 0.96, 1);
  plazaRing.position.y = 0.02;
  root.add(plazaRing);

  const pitchTex = createFootballPitchTexture(
    maxAnisotropy,
    turfStripes.dark,
    turfStripes.light
  );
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

  // Goals & Nets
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

  const goalW = 4.6;
  const goalH = 1.65;
  const goalD = 1.35;
  const goalPostGeo = new THREE.CylinderGeometry(0.07, 0.07, goalH, 10);
  const crossbarGeo = new THREE.CylinderGeometry(0.07, 0.07, goalW + 0.14, 10);
  const backNetGeo = new THREE.PlaneGeometry(goalW, goalH);
  const topNetGeo = new THREE.PlaneGeometry(goalD, goalW);
  const sideNetGeo = new THREE.PlaneGeometry(goalD, goalH);

  [-1, 1].forEach((signX) => {
    const gx = signX * 16.55;

    const leftPost = new THREE.Mesh(goalPostGeo, postMat);
    leftPost.position.set(gx, goalH / 2 + 0.04, -goalW / 2);
    root.add(leftPost);

    const rightPost = new THREE.Mesh(goalPostGeo, postMat);
    rightPost.position.set(gx, goalH / 2 + 0.04, goalW / 2);
    root.add(rightPost);

    const crossbar = new THREE.Mesh(crossbarGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, goalH + 0.04, 0);
    root.add(crossbar);

    const backNet = new THREE.Mesh(backNetGeo, netMat);
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(gx + signX * goalD, goalH / 2 + 0.04, 0);
    root.add(backNet);

    const topNet = new THREE.Mesh(topNetGeo, netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(gx + signX * (goalD / 2), goalH + 0.04, 0);
    root.add(topNet);

    [-goalW / 2, goalW / 2].forEach((szNet) => {
      const sideNet = new THREE.Mesh(sideNetGeo, netMat);
      sideNet.position.set(gx + signX * (goalD / 2), goalH / 2 + 0.04, szNet);
      root.add(sideNet);
    });
  });

  // Corner Flags
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const flagPoleGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8);
  const flagPennantGeo = new THREE.PlaneGeometry(0.32, 0.2);
  [
    [-16.55, -10.9],
    [16.55, -10.9],
    [-16.55, 10.9],
    [16.55, 10.9],
  ].forEach(([fx, fz]) => {
    const pole = new THREE.Mesh(flagPoleGeo, postMat);
    pole.position.set(fx, 0.49, fz);
    root.add(pole);

    const pennant = new THREE.Mesh(flagPennantGeo, flagMat);
    pennant.position.set(fx + 0.16, 0.82, fz);
    root.add(pennant);
  });

  // Team Dugouts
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
  const dugoutBenchGeo = new THREE.BoxGeometry(4.4, 0.92, 1.05);
  const dugoutCanopyGeo = new THREE.BoxGeometry(4.5, 0.12, 1.2);
  [-6.5, 6.5].forEach((dx, idx) => {
    const bench = new THREE.Mesh(dugoutBenchGeo, dugoutMat);
    bench.position.set(dx, 0.46, -11.95);
    root.add(bench);

    const canopyRoof = new THREE.Mesh(
      dugoutCanopyGeo,
      idx === 0 ? homeDugoutMat : awayDugoutMat
    );
    canopyRoof.position.set(dx, 1.0, -11.95);
    root.add(canopyRoof);
  });

  // Perimeter LED Ad Boards
  const ledBanner = `${match.homeTeam.toUpperCase()}  vs  ${match.awayTeam.toUpperCase()}  ·  ${groundName.toUpperCase()}`;
  const ledTex = createLedBoardTexture(
    maxAnisotropy,
    ledBanner,
    match.homeColor,
    match.awayColor
  );
  disposables.push(ledTex);
  const adMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ledTex,
    emissive: 0xffffff,
    emissiveMap: ledTex,
    emissiveIntensity: 0.72,
    roughness: 0.28,
  });
  const zAdGeo = new THREE.BoxGeometry(34, 0.72, 0.18);
  const xAdGeo = new THREE.BoxGeometry(0.18, 0.72, 22);
  [-12.8, 12.8].forEach((zAd) => {
    const board = new THREE.Mesh(zAdGeo, adMat);
    board.position.set(0, 0.38, zAd);
    root.add(board);
  });
  [-19.2, 19.2].forEach((xAd) => {
    const board = new THREE.Mesh(xAdGeo, adMat);
    board.position.set(xAd, 0.38, 0);
    root.add(board);
  });

  // Floodlight towers
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.3,
  });
  const floodLampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.55,
  });
  const floodConeMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.03,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const towerPoleGeo = new THREE.CylinderGeometry(0.32, 0.55, 18, 10);
  const floodHeadGeo = new THREE.BoxGeometry(3.2, 1.7, 0.55);
  const floodConeGeo = new THREE.ConeGeometry(8.2, 24, 16, 1, true);
  if (!isBoxStadium) {
    [
      [-28, -22],
      [28, -22],
      [-28, 22],
      [28, 22],
    ].forEach(([tx, tz]) => {
      const pole = new THREE.Mesh(towerPoleGeo, towerMat);
      pole.position.set(tx, 9.0, tz);
      root.add(pole);

      const head = new THREE.Mesh(floodHeadGeo, floodLampMat);
      head.position.set(tx, 17.6, tz);
      head.lookAt(0, 0, 0);
      root.add(head);

      const cone = new THREE.Mesh(floodConeGeo, floodConeMat);
      cone.position.set(tx * 0.56, 10.2, tz * 0.56);
      cone.lookAt(0, 0.2, 0);
      cone.rotateX(Math.PI / 2);
      root.add(cone);
    });
  }

  // Scoreboard Jumbotron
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
    leg.position.set(sxLeg, 9.8, -28.6);
    root.add(leg);
  });
  const jumbotronHousing = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 6.1, 0.65),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.75,
      roughness: 0.3,
    })
  );
  jumbotronHousing.position.set(0, 12.3, -28.6);
  root.add(jumbotronHousing);

  const jumbotronScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 5.5),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: scoreboardTex,
      emissive: 0xffffff,
      emissiveMap: scoreboardTex,
      emissiveIntensity: 0.8,
      roughness: 0.3,
    })
  );
  jumbotronScreen.position.set(0, 12.3, -28.26);
  root.add(jumbotronScreen);

  // Dense multi-tier structural stands + stairways + vomitory tunnels
  const standMat = new THREE.MeshStandardMaterial({
    color: isBoxStadium ? 0x2b1218 : 0x151e2f,
    roughness: 0.82,
    metalness: 0.16,
  });
  const stepWallMat = new THREE.MeshStandardMaterial({
    color: 0x243044,
    roughness: 0.86,
    metalness: 0.1,
  });
  const standTrimMat = new THREE.MeshStandardMaterial({
    color: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0xe11d48 : 0xf59e0b,
    emissive: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0x9f1239 : 0xd97706,
    emissiveIntensity: 0.48,
    roughness: 0.3,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.74,
    roughness: 0.28,
    side: THREE.DoubleSide,
  });
  const vomitoryMat = new THREE.MeshStandardMaterial({
    color: 0x05080f,
    roughness: 0.9,
  });

  // Touchline stepped bowl (continuous concrete treads matching North & South stands)
  const touchSteps = [
    { distZ: 14.5, y: 0.75, depth: 2.2 },
    { distZ: 16.0, y: 1.35, depth: 1.5 },
    { distZ: 17.2, y: 1.9, depth: 2.1 },
    { distZ: 18.4, y: 2.45, depth: 1.5 },
    { distZ: 19.4, y: 2.95, depth: 2.1 },
    { distZ: 21.0, y: 4.15, depth: 1.8 },
    { distZ: 22.8, y: 5.2, depth: 2.2 },
    { distZ: 24.1, y: 5.85, depth: 1.8 },
    { distZ: 25.4, y: 6.45, depth: 2.2 },
    { distZ: 26.8, y: 7.25, depth: 2.0 },
  ];

  const touchStepGeos = touchSteps.map(
    (step) => new THREE.BoxGeometry(39.4, step.y, step.depth)
  );
  const concourseWallGeo = new THREE.BoxGeometry(40.2, 9.4, 0.75);
  const canopyGeo = new THREE.BoxGeometry(40.4, 0.34, isBoxStadium ? 7.4 : 4.2);
  const touchTrimGeo = new THREE.BoxGeometry(39.4, 0.14, 0.16);
  const stairGeo = new THREE.BoxGeometry(0.85, 0.12, 13.8);
  const vomGeo = new THREE.BoxGeometry(1.5, 1.35, 0.9);

  [-1, 1].forEach((sz) => {
    touchSteps.forEach((step, idx) => {
      const mesh = new THREE.Mesh(touchStepGeos[idx], standMat);
      mesh.position.set(0, step.y / 2, sz * step.distZ);
      root.add(mesh);
    });

    const concourseWall = new THREE.Mesh(concourseWallGeo, standMat);
    concourseWall.position.set(0, 4.7, sz * 28.2);
    root.add(concourseWall);

    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 9.6, sz * (isBoxStadium ? 24.8 : 26.8));
    root.add(canopy);

    const trim = new THREE.Mesh(touchTrimGeo, standTrimMat);
    trim.position.set(0, 0.78, sz * 13.35);
    root.add(trim);

    const tierRibbon = new THREE.Mesh(touchTrimGeo, standTrimMat);
    tierRibbon.position.set(0, 3.85, sz * 20.6);
    root.add(tierRibbon);

    // Concrete radial stairways & dark vomitory portals
    [-14.5, -7.2, 0, 7.2, 14.5].forEach((aisleX) => {
      const stair = new THREE.Mesh(stairGeo, stepWallMat);
      stair.position.set(aisleX, 3.85, sz * 20.6);
      stair.rotation.x = sz * 0.45;
      root.add(stair);

      const portal = new THREE.Mesh(vomGeo, vomitoryMat);
      portal.position.set(aisleX, 4.4, sz * 21.6);
      root.add(portal);
    });
  });

  // Goal-End stepped stands
  const goalSteps = [
    { distX: 21.2, y: 1.7, depth: 2.0 },
    { distX: 22.6, y: 2.35, depth: 1.8 },
    { distX: 23.9, y: 2.95, depth: 2.0 },
    { distX: 25.6, y: 4.15, depth: 1.8 },
    { distX: 27.4, y: 5.2, depth: 2.2 },
    { distX: 28.7, y: 5.85, depth: 1.8 },
    { distX: 30.0, y: 6.45, depth: 2.2 },
    { distX: 31.4, y: 7.25, depth: 2.0 },
  ];
  const goalStepGeos = goalSteps.map(
    (step) => new THREE.BoxGeometry(step.depth, step.y, 27.4)
  );
  const endWallGeo = new THREE.BoxGeometry(0.75, 9.4, 28.4);
  const endCanopyGeo = new THREE.BoxGeometry(isBoxStadium ? 7.2 : 4.0, 0.34, 28.4);
  const goalTrimGeo = new THREE.BoxGeometry(0.16, 0.14, 27.4);

  [-1, 1].forEach((sx) => {
    goalSteps.forEach((step, idx) => {
      const mesh = new THREE.Mesh(goalStepGeos[idx], standMat);
      mesh.position.set(sx * step.distX, step.y / 2, 0);
      root.add(mesh);
    });

    const endWall = new THREE.Mesh(endWallGeo, standMat);
    endWall.position.set(sx * 32.8, 4.7, 0);
    root.add(endWall);

    const endCanopy = new THREE.Mesh(endCanopyGeo, canopyMat);
    endCanopy.position.set(sx * (isBoxStadium ? 29.4 : 31.4), 9.6, 0);
    root.add(endCanopy);

    const goalTrim = new THREE.Mesh(goalTrimGeo, standTrimMat);
    goalTrim.position.set(sx * 20.1, 1.72, 0);
    root.add(goalTrim);

    [-8.5, 0, 8.5].forEach((aisleZ) => {
      const portal = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.35, 1.5), vomitoryMat);
      portal.position.set(sx * 26.2, 4.35, aisleZ);
      root.add(portal);
    });
  });

  // 4 Corner Stand Wedges bridging touchline & goal-end terraces cleanly
  const cornerCenters: Array<[number, number, number]> = [
    [22.4, 15.8, Math.PI * 0.25],
    [-22.4, 15.8, -Math.PI * 0.25],
    [22.4, -15.8, Math.PI * 0.75],
    [-22.4, -15.8, -Math.PI * 0.75],
  ];
  const cornerBlockGeo = new THREE.BoxGeometry(10.8, 6.2, 9.6);
  cornerCenters.forEach(([cx, cz, rot]) => {
    const cornerBase = new THREE.Mesh(cornerBlockGeo, standMat);
    cornerBase.position.set(cx, 3.1, cz);
    cornerBase.rotation.y = rot;
    root.add(cornerBase);
  });

  // Stadium-specific architectural crown
  if (isBoxStadium) {
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.25,
    });
    const fasciaLightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.25,
    });
    [
      [-30.5, -26.5],
      [30.5, -26.5],
      [-30.5, 26.5],
      [30.5, 26.5],
    ].forEach(([cx, cz]) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.48, 12.2, 8), trussMat);
      mast.position.set(cx, 6.1, cz);
      root.add(mast);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 8.6), trussMat);
      brace.position.set(cx * 0.89, 11.2, cz * 0.89);
      brace.lookAt(0, 9.6, 0);
      root.add(brace);
    });

    [-21.2, 21.2].forEach((fz) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(44, 0.24, 0.24), fasciaLightMat);
      bar.position.set(0, 9.45, fz);
      root.add(bar);
    });
    [-26.0, 26.0].forEach((fx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 34), fasciaLightMat);
      bar.position.set(fx, 9.45, 0);
      root.add(bar);
    });
  } else {
    // Night Oval Bowl Stadium (matches Reference 1: 360° oval roof + floodlight ring + golden exterior colonnade)
    const ovalRoof = new THREE.Mesh(
      new THREE.RingGeometry(24.8, 37.2, 64),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.34,
        side: THREE.DoubleSide,
      })
    );
    ovalRoof.rotation.x = -Math.PI / 2;
    ovalRoof.scale.set(1.18, 0.96, 1);
    ovalRoof.position.y = 9.9;
    root.add(ovalRoof);

    // Radial roof ribs
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.3 });
    const ribGeo = new THREE.BoxGeometry(0.22, 0.22, 12.2);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(Math.sin(a) * 31.0 * 1.18, 9.82, Math.cos(a) * 31.0 * 0.96);
      rib.rotation.y = a;
      root.add(rib);
    }

    const floodHalo = new THREE.Mesh(
      new THREE.TorusGeometry(25.0, 0.32, 8, 64),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f2fe,
        emissiveIntensity: 1.65,
      })
    );
    floodHalo.rotation.x = Math.PI / 2;
    floodHalo.scale.set(1.18, 0.96, 1);
    floodHalo.position.y = 9.7;
    root.add(floodHalo);

    const colonnadeMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.98,
      roughness: 0.35,
    });
    const pillarGeo = new THREE.BoxGeometry(0.75, 5.2, 0.75);
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      const px = Math.cos(angle) * 40.5;
      const pz = Math.sin(angle) * 33.4;
      const pillar = new THREE.Mesh(pillarGeo, colonnadeMat);
      pillar.position.set(px, 2.6, pz);
      pillar.lookAt(0, 2.6, 0);
      root.add(pillar);
    }

    const arcadeRing = new THREE.Mesh(
      new THREE.TorusGeometry(34.8, 0.28, 8, 56),
      colonnadeMat
    );
    arcadeRing.rotation.x = Math.PI / 2;
    arcadeRing.scale.set(1.18, 0.96, 1);
    arcadeRing.position.y = 5.3;
    root.add(arcadeRing);
  }

  // Generate 4,200+ dense instanced stadium shell seats & live spectators
  const spacing = isLite ? 0.92 : 0.66;
  const crowdSlots: CrowdSlot[] = [];
  const primarySeatColor = isBoxStadium ? 0xb91c1c : 0x1d4ed8;
  const altSeatColor = isBoxStadium ? 0x991b1b : 0x0f172a;

  // Touchline dense rows (10 stepped rows North & South)
  [-1, 1].forEach((sz) => {
    for (const step of touchSteps) {
      crowdSlots.push(
        ...sampleLineSlots({
          x0: -18.8,
          x1: 18.8,
          z0: sz * step.distZ,
          z1: sz * step.distZ,
          y: step.y,
          spacing,
          aisleEvery: isLite ? 11 : 15,
          seatColorHex: primarySeatColor,
          occupancyBias: step.distZ > 21 ? 0.05 : 0,
        })
      );
    }
  });

  // Goal-end dense rows (8 stepped rows East & West)
  [-1, 1].forEach((sx) => {
    for (const step of goalSteps) {
      crowdSlots.push(
        ...sampleLineSlots({
          x0: sx * step.distX,
          x1: sx * step.distX,
          z0: -13.0,
          z1: 13.0,
          y: step.y,
          spacing,
          aisleEvery: isLite ? 10 : 14,
          seatColorHex: primarySeatColor,
          occupancyBias: step.distX > 25 ? 0.05 : -0.02,
        })
      );
    }
  });

  // Corner bowl fill arcs (4 quadrants bridging North/South & East/West)
  const cornerArcAngles: Array<[number, number]> = [
    [0.14, 0.62],
    [Math.PI * 0.5 + 0.14, Math.PI * 0.5 + 0.62],
    [Math.PI + 0.14, Math.PI + 0.62],
    [Math.PI * 1.5 + 0.14, Math.PI * 1.5 + 0.62],
  ];
  for (let rIdx = 0; rIdx < 7; rIdx++) {
    const rx = 25.4 + rIdx * 1.25;
    const rz = 18.6 + rIdx * 1.05;
    const ry = 2.0 + rIdx * 0.72;
    for (const [startA, endA] of cornerArcAngles) {
      crowdSlots.push(
        ...sampleEllipticalRingSlots({
          radiusX: rx,
          radiusZ: rz,
          y: ry,
          startRad: startA,
          endRad: endA,
          spacing: spacing * 1.04,
          aisleEvery: 12,
          seatColorHex: rIdx % 2 === 0 ? primarySeatColor : altSeatColor,
          occupancyBias: 0.04,
        })
      );
    }
  }

  // Extra upper-bowl ring for Night Oval Bowl
  if (!isBoxStadium) {
    for (let ring = 0; ring < 3; ring++) {
      crowdSlots.push(
        ...sampleEllipticalRingSlots({
          radiusX: 32.8 + ring * 1.2,
          radiusZ: 28.0 + ring * 0.95,
          y: 7.45 + ring * 0.55,
          spacing: spacing * 1.06,
          aisleEvery: 16,
          seatColorHex: altSeatColor,
          occupancyBias: 0.06,
        })
      );
    }
  }

  const homeColorHex = new THREE.Color(match.homeColor).getHex();
  const awayColorHex = new THREE.Color(match.awayColor).getHex();
  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: primarySeatColor,
    altSeatColor,
    teamColors: [homeColorHex, awayColorHex],
    occupancy: isBoxStadium ? 0.86 : 0.91,
    seed: event.id.length * 101 + (isBoxStadium ? 17 : 43),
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
        position: new THREE.Vector3(28, 28, 35),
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
