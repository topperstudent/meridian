import * as THREE from 'three';

let sharedGradientMap: THREE.DataTexture | null = null;

/**
 * Shared 4-band stepped cel-shading gradient map for crisp anime visuals.
 * Tagged with __sharedAnimeTex so per-venue scene disposal never disposes it.
 */
export function getAnimeGradientMap(): THREE.DataTexture {
  if (sharedGradientMap) return sharedGradientMap;

  const bands = new Uint8Array([92, 152, 210, 255]);
  const tex = new THREE.DataTexture(bands, bands.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.userData.__sharedAnimeTex = true;

  sharedGradientMap = tex;
  return tex;
}

export interface AnimeToonOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  emissive?: THREE.ColorRepresentation;
  emissiveMap?: THREE.Texture;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
}

/**
 * Creates a clean anime cel-shaded MeshToonMaterial using the shared stepped gradient map.
 * Adds a subtle color-matched shadow lift when no explicit emissive or texture map is supplied
 * so shaded stadium bowls keep rich anime cobalt/slate tones instead of muddy black.
 */
export function createAnimeToonMaterial(opts: AnimeToonOptions = {}): THREE.MeshToonMaterial {
  const baseColor = opts.color ?? 0xffffff;
  const hasExplicitEmissive = opts.emissive !== undefined || opts.emissiveMap !== undefined;

  return new THREE.MeshToonMaterial({
    color: baseColor,
    gradientMap: getAnimeGradientMap(),
    ...(opts.map ? { map: opts.map } : {}),
    ...(hasExplicitEmissive
      ? {
          emissive: opts.emissive ?? 0xffffff,
          ...(opts.emissiveMap ? { emissiveMap: opts.emissiveMap } : {}),
          emissiveIntensity: opts.emissiveIntensity ?? 1.0,
        }
      : !opts.map && !opts.transparent
      ? {
          emissive: baseColor,
          emissiveIntensity: 0.14,
        }
      : {}),
    ...(opts.transparent !== undefined ? { transparent: opts.transparent } : {}),
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.side !== undefined ? { side: opts.side } : {}),
    ...(opts.depthWrite !== undefined ? { depthWrite: opts.depthWrite } : {}),
  });
}
