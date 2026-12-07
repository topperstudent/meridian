import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../data/events';
import type { SeatData } from '../utils/bookingLogic';
import { createStandardSeatGeometry } from './seatGeometries';
import { buildCinemaScene } from './builders/cinemaBuilder';
import { buildBasketballScene } from './builders/basketballBuilder';
import { buildCourtSportScene } from './builders/courtSportsBuilder';
import { buildCricketScene } from './builders/cricketBuilder';
import { buildFootballScene } from './builders/footballBuilder';
import { buildShowArenaScene } from './builders/showArenaBuilder';

export {
  SEAT_PALETTES,
  animateDynamicSeats,
  applySeatMeshState,
} from './seatGeometries';

export interface VenueCameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface BuiltVenueScene {
  root: THREE.Group;
  seatMeshes: THREE.Mesh[];
  seatsById: Map<string, THREE.Mesh>;
  presets: {
    overview: VenueCameraPreset;
    front: VenueCameraPreset;
  };
  setPresentationMode?: (mode: 'crowd' | 'seats') => void;
  crowdStats?: {
    totalVisualSeats: number;
    totalSpectators: number;
  };
  animate?: (elapsedSec: number) => void;
  dispose: () => void;
}

function disposeSceneResources(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  baseDispose: () => void
) {
  baseDispose();
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  for (const item of disposables) {
    try {
      item.dispose();
    } catch {
      // ignore already-disposed resources
    }
  }
  const textureProps = ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'alphaMap'] as const;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (
      mesh.geometry &&
      typeof mesh.geometry.dispose === 'function' &&
      !mesh.geometry.userData?.__sharedSeatGeo &&
      !disposedGeos.has(mesh.geometry)
    ) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
      ? [mesh.material]
      : [];
    for (const mat of mats) {
      if (disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const matRecord = mat as unknown as Record<string, unknown>;
      for (const prop of textureProps) {
        const tex = matRecord[prop] as THREE.Texture | undefined;
        if (tex && typeof tex.dispose === 'function' && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          tex.dispose();
        }
      }
      if (typeof mat.dispose === 'function') {
        mat.dispose();
      }
    }
  });
}

export function buildVenueScene(
  event: EventItem,
  seats: SeatData[],
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  onTextureReady?: () => void,
  venueChoice?: VenueLocationOption,
  qualityMode: 'hd' | 'eco' = 'hd',
  presentationMode: 'crowd' | 'seats' = 'crowd'
): BuiltVenueScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const standardSeatGeo = createStandardSeatGeometry();

  let built: BuiltVenueScene;
  if (event.venueType === 'cinema') {
    built = buildCinemaScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      onTextureReady,
      venueChoice,
      qualityMode,
      presentationMode
    );
  } else if (event.venueType === 'football') {
    built = buildFootballScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      venueChoice,
      qualityMode,
      presentationMode
    );
  } else if (event.venueType === 'cricket') {
    built = buildCricketScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      venueChoice,
      qualityMode,
      presentationMode
    );
  } else if (event.venueType === 'basketball') {
    built = buildBasketballScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      venueChoice,
      qualityMode,
      presentationMode
    );
  } else if (
    event.venueType === 'tennis' ||
    event.venueType === 'badminton' ||
    event.venueType === 'volleyball' ||
    event.venueType === 'kabaddi'
  ) {
    built = buildCourtSportScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      venueChoice,
      qualityMode,
      presentationMode
    );
  } else {
    built = buildShowArenaScene(
      root,
      disposables,
      standardSeatGeo,
      event,
      seats,
      isSoftwareGl,
      maxAnisotropy,
      venueChoice,
      qualityMode,
      presentationMode
    );
  }

  const origDispose = built.dispose;
  built.dispose = () => disposeSceneResources(root, disposables, origDispose);
  return built;
}
