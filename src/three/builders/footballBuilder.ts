import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import { createAnimeToonMaterial } from '../animeMaterials';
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
  createNightAnimeSkyTexture,
  createStadiumApronTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

function getTurfStripes(vibe: VenueLocationOption['vibe'] | undefined) {
  if (vibe === 'emerald') return { dark: '#15803d', light: '#16a34a' };
  if (vibe === 'crimson') return { dark: '#157347', light: '#1ea05c' };
  return { dark: '#15803d', light: '#22a652' };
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

  // Crisp anime stadium night lighting (cobalt ambient + warm & cool dual key beams)
  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.85);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ed, 1.24);
  key.position.set(22, 42, 24);
  root.add(key);

  const pitchFill = new THREE.DirectionalLight(0x60a5fa, 0.62);
  pitchFill.position.set(-22, 34, -20);
  root.add(pitchFill);

  // Starry anime night sky dome with Milky Way & rim-lit horizon clouds
  const nightSkyTex = createNightAnimeSkyTexture();
  disposables.push(nightSkyTex);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(128, 32, 18),
    new THREE.MeshBasicMaterial({
      map: nightSkyTex,
      side: THREE.BackSide,
      fog: false,
    })
  );
  root.add(skyDome);

  const apronTex = createStadiumApronTexture(
    maxAnisotropy,
    venueChoice?.vibe === 'crimson'
      ? 'rgba(244, 63, 94, 0.22)'
      : 'rgba(56, 189, 248, 0.24)'
  );
  disposables.push(apronTex);
  const apronMat = createAnimeToonMaterial({
    color: 0xffffff,
    map: apronTex,
  });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(116, 100), apronMat);
  apron.rotation.x = -Math.PI / 2;
  root.add(apron);

  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(36, 58, 48),
    createAnimeToonMaterial({ color: 0x0d182e })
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
    createAnimeToonMaterial({
      color: 0xffffff,
      map: pitchTex,
    })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0.04;
  root.add(pitch);

  // Goals & Nets
  const postMat = createAnimeToonMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.25,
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
  const flagMat = createAnimeToonMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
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
  const dugoutMat = createAnimeToonMaterial({ color: 0x24344d });
  const homeDugoutMat = createAnimeToonMaterial({
    color: match.homeColor,
    emissive: match.homeColor,
    emissiveIntensity: 0.3,
  });
  const awayDugoutMat = createAnimeToonMaterial({
    color: match.awayColor,
    emissive: match.awayColor,
    emissiveIntensity: 0.3,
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
  const adMat = createAnimeToonMaterial({
    color: 0xffffff,
    map: ledTex,
    emissive: 0xffffff,
    emissiveMap: ledTex,
    emissiveIntensity: 0.78,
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

  // Anime Floodlight Towers with Crossed Warm Orange + Cool Cyan Volumetric Beams
  const towerMat = createAnimeToonMaterial({ color: 0x3b4d6e });
  const floodFrameMat = createAnimeToonMaterial({ color: 0x1e293b });
  const floodLampMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const orangeConeMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cyanConeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.075,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const towerLegGeo = new THREE.BoxGeometry(0.45, 20.5, 0.45);
  const towerFrameGeo = new THREE.BoxGeometry(4.6, 2.8, 0.48);
  const towerLampGeo = new THREE.BoxGeometry(4.1, 2.3, 0.14);
  const beamConeGeo = new THREE.ConeGeometry(9.2, 36, 18, 1, true);
  beamConeGeo.translate(0, -18, 0);

  [
    [-30, -24],
    [30, -24],
    [-30, 24],
    [30, 24],
  ].forEach(([tx, tz], idx) => {
    const mast = new THREE.Mesh(towerLegGeo, towerMat);
    mast.position.set(tx, 10.25, tz);
    root.add(mast);

    const headGroup = new THREE.Group();
    headGroup.position.set(tx, 19.8, tz);
    headGroup.lookAt(0, 1.5, 0);

    const frame = new THREE.Mesh(towerFrameGeo, floodFrameMat);
    headGroup.add(frame);

    const lampGrid = new THREE.Mesh(towerLampGeo, floodLampMat);
    lampGrid.position.z = 0.22;
    headGroup.add(lampGrid);
    root.add(headGroup);

    // Dual crossed anime light shafts (warm amber-orange + cool cyan) emitting from lamp head
    const warmCone = new THREE.Mesh(beamConeGeo, orangeConeMat);
    warmCone.position.set(tx * 0.96, 19.6, tz * 0.96);
    warmCone.lookAt(-tx * 0.16, 0.5, 0);
    warmCone.rotateX(-Math.PI / 2);
    root.add(warmCone);

    const coolCone = new THREE.Mesh(beamConeGeo, cyanConeMat);
    coolCone.position.set(tx * 0.96, 19.4, tz * 0.96);
    coolCone.lookAt(idx % 2 === 0 ? 5 : -5, 0.5, 0);
    coolCone.rotateX(-Math.PI / 2);
    root.add(coolCone);
  });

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
    createAnimeToonMaterial({ color: 0x0f172a })
  );
  jumbotronHousing.position.set(0, 12.3, -28.6);
  root.add(jumbotronHousing);

  const jumbotronScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 5.5),
    createAnimeToonMaterial({
      color: 0xffffff,
      map: scoreboardTex,
      emissive: 0xffffff,
      emissiveMap: scoreboardTex,
      emissiveIntensity: 0.85,
    })
  );
  jumbotronScreen.position.set(0, 12.3, -28.26);
  root.add(jumbotronScreen);

  // Anime Multi-tier Stands + Concrete Stairways + Warm Amber Fascia Lights
  const standMat = createAnimeToonMaterial({
    color: isBoxStadium ? 0x2a1830 : 0x1b2b4a,
  });
  const stepWallMat = createAnimeToonMaterial({ color: 0x3b4d6b });
  const handrailMat = createAnimeToonMaterial({
    color: 0xcbd5e1,
    emissive: 0x64748b,
    emissiveIntensity: 0.25,
  });
  const standTrimMat = createAnimeToonMaterial({
    color: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0xfb7185 : 0xfbbf24,
    emissive: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0xe11d48 : 0xf59e0b,
    emissiveIntensity: 0.72,
  });
  const canopyMat = createAnimeToonMaterial({
    color: 0x1e3357,
    side: THREE.DoubleSide,
  });
  const vomitoryMat = createAnimeToonMaterial({ color: 0x070d1c });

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
  const touchTrimGeo = new THREE.BoxGeometry(39.4, 0.16, 0.18);
  const stairGeo = new THREE.BoxGeometry(0.95, 0.12, 13.8);
  const railGeo = new THREE.BoxGeometry(0.06, 0.45, 13.6);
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

    const upperRibbon = new THREE.Mesh(touchTrimGeo, standTrimMat);
    upperRibbon.position.set(0, 7.25, sz * 27.6);
    root.add(upperRibbon);

    // Concrete radial stairways with handrails & vomitory portals
    [-14.5, -7.2, 0, 7.2, 14.5].forEach((aisleX) => {
      const stair = new THREE.Mesh(stairGeo, stepWallMat);
      stair.position.set(aisleX, 3.85, sz * 20.6);
      stair.rotation.x = sz * 0.45;
      root.add(stair);

      [-0.48, 0.48].forEach((rx) => {
        const rail = new THREE.Mesh(railGeo, handrailMat);
        rail.position.set(aisleX + rx, 4.18, sz * 20.6);
        rail.rotation.x = sz * 0.45;
        root.add(rail);
      });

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
  const goalTrimGeo = new THREE.BoxGeometry(0.16, 0.16, 27.4);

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

    const goalUpperTrim = new THREE.Mesh(goalTrimGeo, standTrimMat);
    goalUpperTrim.position.set(sx * 25.6, 4.18, 0);
    root.add(goalUpperTrim);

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
    const trussMat = createAnimeToonMaterial({ color: 0x64748b });
    const fasciaLightMat = createAnimeToonMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.15,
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
    for (let rx = -18; rx <= 18; rx += 6) {
      [-24.8, 24.8].forEach((rz) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 7.2), trussMat);
        rib.position.set(rx, 9.42, rz);
        root.add(rib);
      });
    }
  } else {
    const ovalRoof = new THREE.Mesh(
      new THREE.RingGeometry(24.8, 37.2, 64),
      createAnimeToonMaterial({
        color: 0x1e3357,
        side: THREE.DoubleSide,
      })
    );
    ovalRoof.rotation.x = -Math.PI / 2;
    ovalRoof.scale.set(1.18, 0.96, 1);
    ovalRoof.position.y = 9.9;
    root.add(ovalRoof);

    // Radial steel roof trusses matching anime stadium overhead ring
    const ribMat = createAnimeToonMaterial({ color: 0x475569 });
    const ribGeo = new THREE.BoxGeometry(0.24, 0.24, 12.2);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(Math.sin(a) * 31.0 * 1.18, 9.82, Math.cos(a) * 31.0 * 0.96);
      rib.rotation.y = a;
      root.add(rib);
    }

    const floodHalo = new THREE.Mesh(
      new THREE.TorusGeometry(25.0, 0.28, 8, 64),
      createAnimeToonMaterial({
        color: 0xffffff,
        emissive: 0xbae6fd,
        emissiveIntensity: 1.4,
      })
    );
    floodHalo.rotation.x = Math.PI / 2;
    floodHalo.scale.set(1.18, 0.96, 1);
    floodHalo.position.y = 9.7;
    root.add(floodHalo);

    const colonnadeMat = createAnimeToonMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.78,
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

  // Generate clean dense rows of anime blue/slate stadium shell seats (zero crowd figures)
  const spacing = isLite ? 0.92 : 0.66;
  const crowdSlots: CrowdSlot[] = [];
  const primarySeatColor = isBoxStadium ? 0x9f1239 : 0x1e40af;
  const altSeatColor = isBoxStadium ? 0x4c0519 : 0x172554;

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
          seatColorHex: step.distZ > 20 ? altSeatColor : primarySeatColor,
        })
      );
    }
  });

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
          seatColorHex: step.distX > 25 ? altSeatColor : primarySeatColor,
        })
      );
    }
  });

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
        })
      );
    }
  }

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
        })
      );
    }
  }

  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: primarySeatColor,
    altSeatColor,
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
      totalSpectators: 0,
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
    animate: (elapsedSec: number) => {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 1.5);
      orangeConeMat.opacity = 0.055 + wave * 0.025;
      cyanConeMat.opacity = 0.08 - wave * 0.022;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
