import * as THREE from 'three';
import type { EventItem, VenueLocationOption } from '../data/events';
import type { SeatData } from '../utils/bookingLogic';
import { createStandardSeatGeometry } from './seatGeometries';
import { buildCinemaScene } from './builders/cinemaBuilder';
import { buildFootballScene } from './builders/footballBuilder';
import { buildShowArenaScene } from './builders/showArenaBuilder';

export { SEAT_PALETTES, applySeatMeshState } from './seatGeometries';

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
  dispose: () => void;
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

  if (event.venueType === 'cinema') {
    return buildCinemaScene(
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
  }

  if (event.venueType === 'football') {
    return buildFootballScene(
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

  return buildShowArenaScene(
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
