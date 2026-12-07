import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import { addSeatMeshes } from '../seatGeometries';
import {
  createCricketOutfieldTexture,
  createDaylightSkyTexture,
  createMatchScoreboardTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

export function buildCricketScene(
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
    competition: 'T20 INTERNATIONAL',
    homeTeam: 'India',
    awayTeam: 'Australia',
    homeShort: 'IND',
    awayShort: 'AUS',
    homeColor: '#0284c7',
    awayColor: '#ca8a04',
  };
  const groundName = venueChoice?.name ?? event.venueName;
  const groundArea = venueChoice?.areaTag ?? event.city;

  // Crisp daylight illumination (matches bright open-sky cricket ground)
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x15803d, 0.76);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffbeb, 1.32);
  sun.position.set(24, 48, 22);
  root.add(sun);

  const skyBounce = new THREE.DirectionalLight(0x93c5fd, 0.42);
  skyBounce.position.set(-22, 28, -24);
  root.add(skyBounce);

  // Open-top daylight sky dome with soft cumulus clouds
  const skyTex = createDaylightSkyTexture();
  disposables.push(skyTex);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(112, 24, 14),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
    })
  );
  root.add(skyDome);

  // Outer concourse base slab
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.12,
  });
  const apron = new THREE.Mesh(new THREE.CircleGeometry(40, 56), apronMat);
  apron.rotation.x = -Math.PI / 2;
  root.add(apron);

  // Circular radial-mowed emerald outfield + 30-yard circle + 22-yard pitch
  const outfieldTex = createCricketOutfieldTexture(maxAnisotropy);
  disposables.push(outfieldTex);
  const outfield = new THREE.Mesh(
    new THREE.CircleGeometry(21.2, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: outfieldTex,
      roughness: 0.82,
      metalness: 0.03,
    })
  );
  outfield.rotation.x = -Math.PI / 2;
  outfield.position.y = 0.04;
  root.add(outfield);

  // 3D Boundary cushion rope ring
  const boundaryPad = new THREE.Mesh(
    new THREE.TorusGeometry(20.6, 0.18, 8, 64),
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.4,
      metalness: 0.1,
    })
  );
  boundaryPad.rotation.x = Math.PI / 2;
  boundaryPad.position.y = 0.16;
  root.add(boundaryPad);

  // 3D Wooden Stumps + Bails at both ends of center pitch
  const stumpMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    roughness: 0.35,
  });
  const bailMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
  });
  const stumpGeo = new THREE.CylinderGeometry(0.028, 0.03, 0.42, 6);
  const bailGeo = new THREE.BoxGeometry(0.32, 0.03, 0.03);
  [-1.85, 1.85].forEach((pz) => {
    [-0.11, 0, 0.11].forEach((px) => {
      const stump = new THREE.Mesh(stumpGeo, stumpMat);
      stump.position.set(px, 0.25, pz);
      root.add(stump);
    });
    const bails = new THREE.Mesh(bailGeo, bailMat);
    bails.position.set(0, 0.47, pz);
    root.add(bails);
  });

  // 360° Stepped Circular Stadium Bowl matching the 5 seat rings
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.84,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const riserMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });

  const bowlTiers = [
    { inner: 21.5, outer: 24.0, y: 1.14, riserH: 1.15 },
    { inner: 23.9, outer: 26.2, y: 2.34, riserH: 1.22 },
    { inner: 26.1, outer: 28.6, y: 3.54, riserH: 1.22 },
    { inner: 28.5, outer: 32.1, y: 6.09, riserH: 2.56 },
    { inner: 32.0, outer: 35.6, y: 7.49, riserH: 1.42 },
  ];

  for (const tier of bowlTiers) {
    const deck = new THREE.Mesh(new THREE.RingGeometry(tier.inner, tier.outer, 56), deckMat);
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = tier.y;
    root.add(deck);

    const riser = new THREE.Mesh(
      new THREE.CylinderGeometry(tier.inner, tier.inner, tier.riserH, 56, 1, true),
      riserMat
    );
    riser.position.y = tier.y - tier.riserH / 2;
    root.add(riser);
  }

  // Mid-tier LED fascia ribbon + outer cylindrical stadium wall
  const midRibbon = new THREE.Mesh(
    new THREE.CylinderGeometry(28.44, 28.44, 0.42, 56, 1, true),
    ribbonMat
  );
  midRibbon.position.y = 5.45;
  root.add(midRibbon);

  const outerShell = new THREE.Mesh(
    new THREE.CylinderGeometry(35.6, 35.6, 13.8, 56, 1, true),
    riserMat
  );
  outerShell.position.y = 6.9;
  root.add(outerShell);

  // Open-top steel truss sky canopy ring + radial beams (matches cricket daylight reference)
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.82,
    roughness: 0.28,
    side: THREE.DoubleSide,
  });
  const canopyShadeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.26,
    roughness: 0.25,
    metalness: 0.55,
    side: THREE.DoubleSide,
  });

  const skyCanopyShade = new THREE.Mesh(new THREE.RingGeometry(24.6, 35.8, 56), canopyShadeMat);
  skyCanopyShade.rotation.x = -Math.PI / 2;
  skyCanopyShade.position.y = 13.8;
  root.add(skyCanopyShade);

  [24.6, 28.2, 31.9, 35.6].forEach((ringR) => {
    const purlin = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.14, 6, 56), steelMat);
    purlin.rotation.x = Math.PI / 2;
    purlin.position.y = 13.75;
    root.add(purlin);
  });

  const radialBeamGeo = new THREE.BoxGeometry(0.18, 0.24, 11.4);
  const beamCount = 28;
  for (let i = 0; i < beamCount; i++) {
    const angle = (i / beamCount) * Math.PI * 2;
    const beam = new THREE.Mesh(radialBeamGeo, steelMat);
    const midR = 30.1;
    beam.position.set(Math.sin(angle) * midR, 13.72, Math.cos(angle) * midR);
    beam.rotation.y = angle;
    root.add(beam);
  }

  // Dual suspended match scoreboards along the inner steel canopy ring
  const scoreboardTex = createMatchScoreboardTexture(maxAnisotropy, {
    competition: match.competition,
    homeShort: match.homeShort,
    awayShort: match.awayShort,
    homeColor: match.homeColor,
    awayColor: match.awayColor,
    kickoff: event.showtimes[0] ?? '14:30 IST',
    groundLine: `${groundName.toUpperCase()} · ${groundArea.toUpperCase()}`,
  });
  disposables.push(scoreboardTex);

  const boardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: scoreboardTex,
    emissive: 0xffffff,
    emissiveMap: scoreboardTex,
    emissiveIntensity: 0.58,
    roughness: 0.3,
  });
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.72,
    roughness: 0.32,
  });

  [-0.58, 0.58].forEach((theta) => {
    const rBoard = 24.4;
    const bx = Math.sin(theta) * rBoard;
    const bz = -Math.cos(theta) * rBoard;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.6, 0.4), housingMat);
    housing.position.set(bx, 12.1, bz);
    housing.lookAt(0, 10.5, 0);
    root.add(housing);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 3.2), boardMat);
    screen.position.set(bx * 0.988, 12.1, bz * 0.988);
    screen.lookAt(0, 10.5, 0);
    root.add(screen);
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
        position: new THREE.Vector3(0, 14.8, 34.5),
        target: new THREE.Vector3(0, 1.8, -4.0),
      },
      front: {
        position: new THREE.Vector3(0, 4.6, 21.8),
        target: new THREE.Vector3(0, 0.4, 0),
      },
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
