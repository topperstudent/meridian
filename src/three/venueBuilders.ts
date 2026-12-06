import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../data/events';
import type { SeatData } from '../utils/bookingLogic';
import { createStandardSeatGeometry } from './seatGeometries';
import { buildCinemaScene } from './builders/cinemaBuilder';
import { buildBasketballScene } from './builders/basketballBuilder';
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
  animate?: (elapsedSec: number) => void;
  dispose: () => void;
}

function disposeSceneResources(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  baseDispose: () => void
) {
  baseDispose();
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
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
      ? [mesh.material]
      : [];
    for (const mat of mats) {
      const matRecord = mat as unknown as Record<string, unknown>;
      for (const prop of textureProps) {
        const tex = matRecord[prop];
        if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
          (tex as THREE.Texture).dispose();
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
  venueChoice?: VenueLocationOption
): BuiltVenueScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const standardSeatGeo = createStandardSeatGeometry();
  disposables.push(standardSeatGeo);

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
      venueChoice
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
      venueChoice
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
      venueChoice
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
      venueChoice
    );
  }

  const origDispose = built.dispose;
  built.dispose = () => disposeSceneResources(root, disposables, origDispose);
  return built;
}
