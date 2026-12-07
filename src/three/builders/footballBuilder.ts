import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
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
  venueChoice?: VenueLocationOption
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

  const hemi = new THREE.HemisphereLight(0x7fb4f2, 0x07120e, 0.44);
  root.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ed, 0.84);
  key.position.set(22, 38, 24);
  root.add(key);

  const pitchFill = new THREE.DirectionalLight(0xdbeafe, 0.36);
  pitchFill.position.set(-20, 32, -18);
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
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(96, 84), apronMat);
  apron.rotation.x = -Math.PI / 2;
  root.add(apron);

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

  const camTripodMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.3,
  });
  const camStandGeo = new THREE.CylinderGeometry(0.06, 0.22, 1.1, 6);
  const camBodyGeo = new THREE.BoxGeometry(0.45, 0.28, 0.32);
  [
    [-18.2, -11.6],
    [18.2, 11.6],
  ].forEach(([cx, cz]) => {
    const stand = new THREE.Mesh(camStandGeo, camTripodMat);
    stand.position.set(cx, 0.55, cz);
    root.add(stand);

    const camBody = new THREE.Mesh(camBodyGeo, camTripodMat);
    camBody.position.set(cx, 1.18, cz);
    camBody.lookAt(0, 0.5, 0);
    root.add(camBody);
  });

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
  const zAdGeo = new THREE.BoxGeometry(32, 0.72, 0.18);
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

  const towerMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.3,
  });
  const floodLampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.45,
  });
  const floodConeMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.032,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const towerPoleGeo = new THREE.CylinderGeometry(0.32, 0.55, 18, 10);
  const floodHeadGeo = new THREE.BoxGeometry(3.2, 1.7, 0.55);
  const floodConeGeo = new THREE.ConeGeometry(7.8, 24, 16, 1, true);

  [
    [-26, -21],
    [26, -21],
    [-26, 21],
    [26, 21],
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
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.75,
      roughness: 0.3,
    })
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
      emissiveIntensity: 0.78,
      roughness: 0.3,
    })
  );
  jumbotronScreen.position.set(0, 12.3, -26.96);
  root.add(jumbotronScreen);

  const standMat = new THREE.MeshStandardMaterial({
    color: isBoxStadium ? 0x3b121c : 0x131b2b,
    roughness: 0.78,
    metalness: 0.18,
  });
  const standTrimMat = new THREE.MeshStandardMaterial({
    color: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0xe11d48 : 0xf59e0b,
    emissive: isBoxStadium || venueChoice?.vibe === 'crimson' ? 0x9f1239 : 0xd97706,
    emissiveIntensity: 0.48,
    roughness: 0.3,
  });

  const touchSteps = [
    { distZ: 14.5, y: 0.75, depth: 2.2 },
    { distZ: 17.0, y: 1.9, depth: 2.3 },
    { distZ: 19.2, y: 2.95, depth: 2.3 },
    { distZ: 22.8, y: 5.2, depth: 2.4 },
    { distZ: 25.2, y: 6.45, depth: 2.5 },
  ];

  const touchStepGeos = touchSteps.map(
    (step) => new THREE.BoxGeometry(32.5, step.y, step.depth)
  );
  const concourseWallGeo = new THREE.BoxGeometry(33.4, 8.8, 0.7);
  const canopyGeo = new THREE.BoxGeometry(33.4, 0.35, isBoxStadium ? 5.8 : 2.6);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.74,
    roughness: 0.28,
  });
  const touchTrimGeo = new THREE.BoxGeometry(32.5, 0.14, 0.14);

  [-1, 1].forEach((sz) => {
    touchSteps.forEach((step, idx) => {
      const mesh = new THREE.Mesh(touchStepGeos[idx], standMat);
      mesh.position.set(0, step.y / 2, sz * step.distZ);
      root.add(mesh);
    });

    const concourseWall = new THREE.Mesh(concourseWallGeo, standMat);
    concourseWall.position.set(0, 4.4, sz * 26.8);
    root.add(concourseWall);

    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 9.2, sz * (isBoxStadium ? 24.4 : 26.4));
    root.add(canopy);

    const trim = new THREE.Mesh(touchTrimGeo, standTrimMat);
    trim.position.set(0, 0.78, sz * 13.35);
    root.add(trim);
  });

  const goalSteps = [
    { distX: 21.6, y: 1.9, depth: 2.3 },
    { distX: 23.8, y: 2.95, depth: 2.3 },
    { distX: 27.4, y: 5.2, depth: 2.4 },
    { distX: 29.8, y: 6.45, depth: 2.5 },
  ];
  const goalStepGeos = goalSteps.map(
    (step) => new THREE.BoxGeometry(step.depth, step.y, 23.8)
  );
  const endWallGeo = new THREE.BoxGeometry(0.7, 8.4, 24.6);
  const endCanopyGeo = new THREE.BoxGeometry(isBoxStadium ? 5.6 : 2.6, 0.35, 24.6);
  const goalTrimGeo = new THREE.BoxGeometry(0.14, 0.14, 23.8);

  [-1, 1].forEach((sx) => {
    goalSteps.forEach((step, idx) => {
      const mesh = new THREE.Mesh(goalStepGeos[idx], standMat);
      mesh.position.set(sx * step.distX, step.y / 2, 0);
      root.add(mesh);
    });

    const endWall = new THREE.Mesh(endWallGeo, standMat);
    endWall.position.set(sx * 31.4, 4.2, 0);
    root.add(endWall);

    const endCanopy = new THREE.Mesh(endCanopyGeo, canopyMat);
    endCanopy.position.set(sx * (isBoxStadium ? 28.9 : 30.8), 9.2, 0);
    root.add(endCanopy);

    const goalTrim = new THREE.Mesh(goalTrimGeo, standTrimMat);
    goalTrim.position.set(sx * 20.4, 1.92, 0);
    root.add(goalTrim);
  });

  if (isBoxStadium) {
    // 4-sided Compact Box Stadium roof halo & 4 corner steel truss towers (matches box_stadium reference)
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.25,
    });
    const fasciaLightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.1,
    });
    [
      [-28.5, -24.5],
      [28.5, -24.5],
      [-28.5, 24.5],
      [28.5, 24.5],
    ].forEach(([cx, cz]) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 11.4, 6), trussMat);
      mast.position.set(cx, 5.7, cz);
      root.add(mast);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 7.6), trussMat);
      brace.position.set(cx * 0.89, 10.6, cz * 0.89);
      brace.lookAt(0, 9.2, 0);
      root.add(brace);
    });

    [-21.4, 21.4].forEach((fz) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(44, 0.22, 0.22), fasciaLightMat);
      bar.position.set(0, 9.05, fz);
      root.add(bar);
    });
    [-26.0, 26.0].forEach((fx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 34), fasciaLightMat);
      bar.position.set(fx, 9.05, 0);
      root.add(bar);
    });
  } else {
    // Night Oval Bowl Stadium: 360° oval roof ring, bright floodlight halo, warm golden exterior colonnade (matches bowl_night reference)
    const ovalRoof = new THREE.Mesh(
      new THREE.RingGeometry(24.5, 35.5, 56),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.34,
        side: THREE.DoubleSide,
      })
    );
    ovalRoof.rotation.x = -Math.PI / 2;
    ovalRoof.scale.set(1.16, 0.94, 1);
    ovalRoof.position.y = 9.4;
    root.add(ovalRoof);

    const floodHalo = new THREE.Mesh(
      new THREE.TorusGeometry(24.8, 0.28, 8, 56),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f2fe,
        emissiveIntensity: 1.55,
      })
    );
    floodHalo.rotation.x = Math.PI / 2;
    floodHalo.scale.set(1.16, 0.94, 1);
    floodHalo.position.y = 9.2;
    root.add(floodHalo);

    const colonnadeMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.95,
      roughness: 0.35,
    });
    const pillarGeo = new THREE.BoxGeometry(0.75, 4.8, 0.75);
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const px = Math.cos(angle) * 38.8;
      const pz = Math.sin(angle) * 32.0;
      const pillar = new THREE.Mesh(pillarGeo, colonnadeMat);
      pillar.position.set(px, 2.4, pz);
      pillar.lookAt(0, 2.4, 0);
      root.add(pillar);
    }

    const arcadeRing = new THREE.Mesh(
      new THREE.TorusGeometry(33.4, 0.25, 8, 48),
      colonnadeMat
    );
    arcadeRing.rotation.x = Math.PI / 2;
    arcadeRing.scale.set(1.16, 0.96, 1);
    arcadeRing.position.y = 4.95;
    root.add(arcadeRing);
  }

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
