import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../../data/events';
import type { SeatData } from '../../utils/bookingLogic';
import { createAnimeToonMaterial } from '../animeMaterials';
import {
  buildCrowdCluster,
  sampleEllipticalRingSlots,
  type CrowdSlot,
} from '../crowdSystem';
import { addSeatMeshes } from '../seatGeometries';
import {
  createCricketOutfieldTexture,
  createDaylightSkyTexture,
  createMatchScoreboardTexture,
  createRunningTrackRingTexture,
} from '../venueTextures';
import type { BuiltVenueScene } from '../venueBuilders';

export const CRICKET_OVAL_SCALE_X = 1.18;
export const CRICKET_OVAL_SCALE_Z = 0.94;

export function buildCricketScene(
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
  const isLite = isSoftwareGl || qualityMode === 'eco';

  // Crisp anime daylight illumination matching Makoto Shinkai sunlit stadium reference
  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x16a34a, 0.95);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffef0, 1.48);
  sun.position.set(24, 54, 22);
  root.add(sun);

  const skyBounce = new THREE.DirectionalLight(0x7dd3fc, 0.56);
  skyBounce.position.set(-22, 30, -24);
  root.add(skyBounce);

  // Open-top anime daylight sky dome with layered cel cumulus clouds
  const skyTex = createDaylightSkyTexture();
  disposables.push(skyTex);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(128, 32, 18),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
    })
  );
  root.add(skyDome);

  // Outer concourse oval apron
  const apronMat = createAnimeToonMaterial({ color: 0x1e3357 });
  const apron = new THREE.Mesh(new THREE.CircleGeometry(42, 64), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
  root.add(apron);

  // Vibrant terracotta anime running track perimeter surrounding the oval turf
  const trackTex = createRunningTrackRingTexture(maxAnisotropy);
  disposables.push(trackTex);
  const trackRing = new THREE.Mesh(
    new THREE.RingGeometry(18.1, 21.55, 72),
    createAnimeToonMaterial({
      color: 0xffffff,
      map: trackTex,
      side: THREE.DoubleSide,
    })
  );
  trackRing.rotation.x = -Math.PI / 2;
  trackRing.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
  trackRing.position.y = 0.03;
  root.add(trackRing);

  // Crisp radial-mowed emerald outfield + 30-yard oval + 22-yard center pitch
  const outfieldTex = createCricketOutfieldTexture(maxAnisotropy);
  disposables.push(outfieldTex);
  const outfield = new THREE.Mesh(
    new THREE.CircleGeometry(18.2, 72),
    createAnimeToonMaterial({
      color: 0xffffff,
      map: outfieldTex,
    })
  );
  outfield.rotation.x = -Math.PI / 2;
  outfield.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
  outfield.position.y = 0.045;
  root.add(outfield);

  // 3D White Oval Boundary Cushion Rope
  const boundaryPad = new THREE.Mesh(
    new THREE.TorusGeometry(17.7, 0.17, 8, 72),
    createAnimeToonMaterial({
      color: 0xf8fafc,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.25,
    })
  );
  boundaryPad.rotation.x = Math.PI / 2;
  boundaryPad.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
  boundaryPad.position.y = 0.16;
  root.add(boundaryPad);

  // 3D Wooden Stumps + Bails at both ends of center pitch
  const stumpMat = createAnimeToonMaterial({ color: 0xfef3c7 });
  const bailMat = createAnimeToonMaterial({ color: 0xf59e0b });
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

  // 360° Anime Royal-Blue & Slate Stepped Oval Bowl + Cantilever Canopy
  const deckMat = createAnimeToonMaterial({
    color: 0x28436e,
    side: THREE.DoubleSide,
  });
  const riserMat = createAnimeToonMaterial({
    color: 0x1c3154,
    side: THREE.DoubleSide,
  });
  const ribbonMat = createAnimeToonMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.42,
  });
  const vomitoryMat = createAnimeToonMaterial({ color: 0x091326 });

  const bowlTiers = [
    { inner: 21.5, outer: 24.0, y: 1.14, riserH: 1.15 },
    { inner: 23.9, outer: 26.2, y: 2.34, riserH: 1.22 },
    { inner: 26.1, outer: 28.6, y: 3.54, riserH: 1.22 },
    { inner: 28.5, outer: 32.1, y: 6.09, riserH: 2.56 },
    { inner: 32.0, outer: 35.8, y: 7.49, riserH: 1.42 },
    { inner: 35.7, outer: 38.6, y: 8.9, riserH: 1.42 },
  ];

  for (const tier of bowlTiers) {
    const deck = new THREE.Mesh(new THREE.RingGeometry(tier.inner, tier.outer, 64), deckMat);
    deck.rotation.x = -Math.PI / 2;
    deck.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
    deck.position.y = tier.y;
    root.add(deck);

    const riser = new THREE.Mesh(
      new THREE.CylinderGeometry(tier.inner, tier.inner, tier.riserH, 64, 1, true),
      riserMat
    );
    riser.scale.set(CRICKET_OVAL_SCALE_X, 1, CRICKET_OVAL_SCALE_Z);
    riser.position.y = tier.y - tier.riserH / 2;
    root.add(riser);
  }

  const midRibbon = new THREE.Mesh(
    new THREE.CylinderGeometry(28.44, 28.44, 0.44, 64, 1, true),
    ribbonMat
  );
  midRibbon.scale.set(CRICKET_OVAL_SCALE_X, 1, CRICKET_OVAL_SCALE_Z);
  midRibbon.position.y = 5.45;
  root.add(midRibbon);

  const outerShell = new THREE.Mesh(
    new THREE.CylinderGeometry(38.6, 38.6, 14.8, 64, 1, true),
    riserMat
  );
  outerShell.scale.set(CRICKET_OVAL_SCALE_X, 1, CRICKET_OVAL_SCALE_Z);
  outerShell.position.y = 7.4;
  root.add(outerShell);

  // Recessed Vomitory Tunnel Portals around mid concrete gallery
  const vomGeo = new THREE.BoxGeometry(1.4, 1.35, 0.8);
  const portalCount = 24;
  for (let i = 0; i < portalCount; i++) {
    const a = (i / portalCount) * Math.PI * 2;
    const vx = Math.sin(a) * 29.2 * CRICKET_OVAL_SCALE_X;
    const vz = Math.cos(a) * 29.2 * CRICKET_OVAL_SCALE_Z;
    const portal = new THREE.Mesh(vomGeo, vomitoryMat);
    portal.position.set(vx, 6.25, vz);
    portal.lookAt(0, 6.25, 0);
    root.add(portal);
  }

  // Open-top cantilevered anime ribbed canopy + 4 floodlight masts rising above rim
  const steelMat = createAnimeToonMaterial({
    color: 0x334155,
    side: THREE.DoubleSide,
  });
  const canopyShadeMat = createAnimeToonMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });

  const skyCanopyShade = new THREE.Mesh(new THREE.RingGeometry(24.6, 38.8, 64), canopyShadeMat);
  skyCanopyShade.rotation.x = -Math.PI / 2;
  skyCanopyShade.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
  skyCanopyShade.position.y = 14.8;
  root.add(skyCanopyShade);

  [24.6, 28.0, 31.6, 35.1, 38.6].forEach((ringR) => {
    const purlin = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.14, 6, 64), steelMat);
    purlin.rotation.x = Math.PI / 2;
    purlin.scale.set(CRICKET_OVAL_SCALE_X, CRICKET_OVAL_SCALE_Z, 1);
    purlin.position.y = 14.74;
    root.add(purlin);
  });

  const radialBeamGeo = new THREE.BoxGeometry(0.2, 0.28, 14.2);
  const beamCount = 40;
  for (let i = 0; i < beamCount; i++) {
    const angle = (i / beamCount) * Math.PI * 2;
    const beam = new THREE.Mesh(radialBeamGeo, steelMat);
    const midR = 31.6;
    beam.position.set(
      Math.sin(angle) * midR * CRICKET_OVAL_SCALE_X,
      14.72,
      Math.cos(angle) * midR * CRICKET_OVAL_SCALE_Z
    );
    beam.rotation.y = angle;
    root.add(beam);
  }

  // Tall daylight floodlight masts rising above canopy perimeter (matching daylight anime reference)
  const mastPoleGeo = new THREE.CylinderGeometry(0.28, 0.42, 9.2, 8);
  const mastHeadGeo = new THREE.BoxGeometry(3.8, 2.0, 0.38);
  const mastLampMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  [0.65, 2.49, 3.79, 5.63].forEach((theta) => {
    const rMast = 37.8;
    const mx = Math.sin(theta) * rMast * CRICKET_OVAL_SCALE_X;
    const mz = Math.cos(theta) * rMast * CRICKET_OVAL_SCALE_Z;
    const pole = new THREE.Mesh(mastPoleGeo, steelMat);
    pole.position.set(mx, 19.2, mz);
    root.add(pole);

    const headFrame = new THREE.Mesh(mastHeadGeo, steelMat);
    headFrame.position.set(mx, 24.0, mz);
    headFrame.lookAt(0, 2, 0);
    root.add(headFrame);

    const lampFace = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.65), mastLampMat);
    lampFace.position.set(mx * 0.992, 24.0, mz * 0.992);
    lampFace.lookAt(0, 2, 0);
    root.add(lampFace);
  });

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

  const boardMat = createAnimeToonMaterial({
    color: 0xffffff,
    map: scoreboardTex,
    emissive: 0xffffff,
    emissiveMap: scoreboardTex,
    emissiveIntensity: 0.72,
  });
  const housingMat = createAnimeToonMaterial({ color: 0x0f172a });

  [-0.58, 0.58].forEach((theta) => {
    const rBoard = 24.4;
    const bx = Math.sin(theta) * rBoard * CRICKET_OVAL_SCALE_X;
    const bz = -Math.cos(theta) * rBoard * CRICKET_OVAL_SCALE_Z;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.6, 0.4), housingMat);
    housing.position.set(bx, 12.6, bz);
    housing.lookAt(0, 10.5, 0);
    root.add(housing);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 3.2), boardMat);
    screen.position.set(bx * 0.988, 12.6, bz * 0.988);
    screen.lookAt(0, 10.5, 0);
    root.add(screen);
  });

  // Dense 360° Royal-Blue Anime Oval Stadium Seats (zero crowd figures)
  const spacing = isLite ? 0.96 : 0.68;
  const ovalRows = [
    { r: 22.1, y: 1.14, color: 0x1d4ed8 },
    { r: 23.1, y: 1.55, color: 0x1d4ed8 },
    { r: 24.4, y: 2.34, color: 0x2563eb },
    { r: 25.4, y: 2.75, color: 0x2563eb },
    { r: 26.6, y: 3.54, color: 0x1d4ed8 },
    { r: 27.6, y: 3.95, color: 0x1d4ed8 },
    { r: 29.5, y: 6.09, color: 0x1e40af },
    { r: 30.8, y: 6.55, color: 0x1e40af },
    { r: 32.1, y: 7.02, color: 0x1e3a8a },
    { r: 33.4, y: 7.49, color: 0x1e3a8a },
    { r: 34.7, y: 7.95, color: 0x172554 },
    { r: 36.2, y: 8.9, color: 0x1e40af },
    { r: 37.5, y: 9.38, color: 0x172554 },
  ];

  const crowdSlots: CrowdSlot[] = [];
  for (const row of ovalRows) {
    crowdSlots.push(
      ...sampleEllipticalRingSlots({
        radiusX: row.r * CRICKET_OVAL_SCALE_X,
        radiusZ: row.r * CRICKET_OVAL_SCALE_Z,
        y: row.y,
        spacing,
        aisleEvery: isLite ? 12 : 16,
        seatColorHex: row.color,
      })
    );
  }

  const crowd = buildCrowdCluster({
    slots: crowdSlots,
    interactiveSeats: seats,
    baseSeatColor: 0x1d4ed8,
    altSeatColor: 0x1e3a8a,
    seed: 9817 + event.id.length * 37,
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
        position: new THREE.Vector3(0, 15.8, 39.5),
        target: new THREE.Vector3(0, 1.8, -3.5),
      },
      front: {
        position: new THREE.Vector3(0, 4.8, 22.8),
        target: new THREE.Vector3(0, 0.4, 0),
      },
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
