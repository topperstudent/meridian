import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { formatINR, type SeatData } from '../utils/bookingLogic';
import { applySeatMeshState, type BuiltVenueScene } from './venueBuilders';

export interface TooltipRefs {
  container: HTMLDivElement | null;
  id: HTMLSpanElement | null;
  price: HTMLSpanElement | null;
  section: HTMLSpanElement | null;
  status: HTMLSpanElement | null;
}

export interface ViewportRuntime {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  venue: BuiltVenueScene | null;
  hoveredMesh: THREE.Mesh | null;
  seatedAnchor: {
    active: boolean;
    basePos: THREE.Vector3;
    baseLook: THREE.Vector3;
    enteredAt: number;
    pointerX: number;
    pointerY: number;
    smoothPointerX: number;
    smoothPointerY: number;
  };
  requestRender: () => void;
  flyTo: (pos: THREE.Vector3, lookAt: THREE.Vector3) => void;
}

export const isSoftwareGl = (() => {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

export function syncTooltipContent(refs: TooltipRefs, seat: SeatData): void {
  if (refs.id) refs.id.textContent = seat.id;
  if (refs.price) refs.price.textContent = formatINR(seat.price);
  if (refs.section) refs.section.textContent = seat.section;
  if (refs.status) {
    if (seat.status === 'selected') {
      refs.status.textContent = 'Selected';
      refs.status.className = 'text-emerald-600 font-bold';
    } else if (seat.status === 'booked') {
      if (seat.bookedByMe) {
        refs.status.textContent = 'Your Seat · Booked';
        refs.status.className = 'text-orange-600 font-bold';
      } else {
        refs.status.textContent = 'Booked';
        refs.status.className = 'text-rose-600 font-bold';
      }
    } else {
      refs.status.textContent = 'Available';
      refs.status.className = 'text-sky-600 font-semibold';
    }
  }
}

export function showTooltipAtClientPoint(
  refs: TooltipRefs,
  seat: SeatData,
  clientX: number,
  clientY: number
): void {
  const tip = refs.container;
  if (!tip) return;
  syncTooltipContent(refs, seat);

  const pad = 16;
  const tipW = 196;
  const tipH = 66;
  let tx = clientX + pad;
  let ty = clientY - tipH - 8;
  if (tx + tipW > window.innerWidth - 12) tx = clientX - tipW - pad;
  if (ty < 12) ty = clientY + pad;

  tip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
  tip.style.opacity = '1';
  tip.setAttribute('aria-hidden', 'false');
}

export function hideTooltipElement(refs: TooltipRefs): void {
  const tip = refs.container;
  if (!tip) return;
  tip.style.opacity = '0';
  tip.setAttribute('aria-hidden', 'true');
}

export function computeSectionFocusCamera(
  seatMeshes: THREE.Mesh[],
  tierKey: string
): { camPos: THREE.Vector3; targetPos: THREE.Vector3 } | null {
  const matching = seatMeshes
    .map((m) => m.userData.seat as SeatData)
    .filter((s) => s.tierKey === tierKey);
  if (matching.length === 0) return null;

  const bySection = new Map<string, SeatData[]>();
  for (const s of matching) {
    const list = bySection.get(s.section) ?? [];
    list.push(s);
    bySection.set(s.section, list);
  }
  const sections = Array.from(bySection.values());
  const focusCluster = sections.find((list) => list.some((s) => s.z >= 0)) ?? sections[0];

  const centroid = new THREE.Vector3();
  const lookAvg = new THREE.Vector3();
  for (const s of focusCluster) {
    centroid.x += s.x;
    centroid.y += s.baseY;
    centroid.z += s.z;
    lookAvg.x += s.lookAt[0];
    lookAvg.y += s.lookAt[1];
    lookAvg.z += s.lookAt[2];
  }
  centroid.divideScalar(focusCluster.length);
  lookAvg.divideScalar(focusCluster.length);

  const forwardDir = lookAvg.clone().sub(centroid);
  forwardDir.y = 0;
  if (forwardDir.lengthSq() < 0.01) forwardDir.set(0, 0, -1);
  else forwardDir.normalize();

  const camPos = centroid
    .clone()
    .addScaledVector(forwardDir, -7.8)
    .add(new THREE.Vector3(0, 5.2, 0));
  const targetPos = centroid.clone().lerp(lookAvg, 0.35);
  return { camPos, targetPos };
}

export function computeSeatEyePose(seat: SeatData): {
  eyePos: THREE.Vector3;
  lookVec: THREE.Vector3;
} {
  const lookVec = new THREE.Vector3(seat.lookAt[0], seat.lookAt[1], seat.lookAt[2]);
  const seatPos = new THREE.Vector3(seat.x, seat.baseY, seat.z);
  const forwardDir = lookVec.clone().sub(seatPos).normalize();
  const eyePos = seatPos.clone().addScaledVector(forwardDir, 0.36);
  eyePos.y = seat.baseY + 1.22;
  return { eyePos, lookVec };
}

export function projectSeatTooltip(
  rt: ViewportRuntime,
  refs: TooltipRefs,
  seat: SeatData
): void {
  const tip = refs.container;
  if (!tip) return;
  syncTooltipContent(refs, seat);

  const rect = rt.renderer.domElement.getBoundingClientRect();
  const projected = new THREE.Vector3(seat.x, seat.baseY + 0.65, seat.z).project(rt.camera);
  const px = THREE.MathUtils.clamp(
    rect.left + ((projected.x + 1) / 2) * rect.width - 88,
    16,
    Math.max(16, window.innerWidth - 210)
  );
  const py = THREE.MathUtils.clamp(
    rect.top + ((-projected.y + 1) / 2) * rect.height - 74,
    16,
    Math.max(16, window.innerHeight - 90)
  );
  tip.style.transform = `translate3d(${Math.round(px)}px, ${Math.round(py)}px, 0)`;
  tip.style.opacity = '1';
  tip.setAttribute('aria-hidden', 'false');
}

export function enterSeatedEyeView(rt: ViewportRuntime, seat: SeatData): void {
  const { eyePos, lookVec } = computeSeatEyePose(seat);
  rt.seatedAnchor.active = true;
  rt.seatedAnchor.basePos.copy(eyePos);
  rt.seatedAnchor.baseLook.copy(lookVec);
  rt.seatedAnchor.enteredAt = performance.now();
  rt.seatedAnchor.pointerX = 0;
  rt.seatedAnchor.pointerY = 0;
  rt.seatedAnchor.smoothPointerX = 0;
  rt.seatedAnchor.smoothPointerY = 0;
  rt.controls.enabled = false;
  rt.flyTo(eyePos, lookVec);
}

export function handleViewportKeyInput(params: {
  e: ReactKeyboardEvent<HTMLDivElement>;
  rt: ViewportRuntime;
  seats: SeatData[];
  kbFocusedSeatId: string | null;
  isSeatedView: boolean;
  setIsSeatedView: (val: boolean) => void;
  focusSeatByStep: (dir: 1 | -1) => void;
  onToggleSeat: (seatId: string) => void;
  onUserOrbit?: () => void;
  setKbAnnouncement: (msg: string) => void;
  setKbHintVisible: (val: boolean) => void;
}): void {
  const {
    e,
    rt,
    seats,
    kbFocusedSeatId,
    isSeatedView,
    setIsSeatedView,
    focusSeatByStep,
    onToggleSeat,
    onUserOrbit,
    setKbAnnouncement,
    setKbHintVisible,
  } = params;
  if (!rt.venue) return;

  setKbHintVisible(true);
  const key = e.key;

  if (key === ']' || key === 'n' || key === 'N') {
    e.preventDefault();
    focusSeatByStep(1);
    return;
  }
  if (key === '[' || key === 'p' || key === 'P') {
    e.preventDefault();
    focusSeatByStep(-1);
    return;
  }

  if (key === 'Enter' || key === ' ') {
    const seat =
      (kbFocusedSeatId ? seats.find((s) => s.id === kbFocusedSeatId) : undefined) ??
      (rt.hoveredMesh?.userData.seat as SeatData | undefined);
    if (seat && seat.status !== 'booked') {
      e.preventDefault();
      const willSelect = seat.status !== 'selected';
      onToggleSeat(seat.id);
      setKbAnnouncement(
        `${willSelect ? 'Selected' : 'Removed'} seat ${seat.id}, ${seat.section}, ${formatINR(seat.price)}.`
      );
    }
    return;
  }

  if (key === 'v' || key === 'V') {
    const fallbackSeat =
      (kbFocusedSeatId ? seats.find((s) => s.id === kbFocusedSeatId) : undefined) ??
      seats.find((s) => s.status === 'selected');
    if (fallbackSeat) {
      e.preventDefault();
      setIsSeatedView(true);
      enterSeatedEyeView(rt, fallbackSeat);
      setKbAnnouncement(
        `Entered eye-level 3D view from seat ${fallbackSeat.id}. Press R to return to overview.`
      );
    }
    return;
  }

  if (key === 'r' || key === 'R' || key === '0' || (key === 'Escape' && isSeatedView)) {
    e.preventDefault();
    setIsSeatedView(false);
    rt.seatedAnchor.active = false;
    rt.controls.enabled = true;
    rt.flyTo(rt.venue.presets.overview.position, rt.venue.presets.overview.target);
    setKbAnnouncement('Camera reset to full venue overview.');
    return;
  }

  if (key === '+' || key === '=' || key === '-' || key === '_') {
    if (isSeatedView) return;
    e.preventDefault();
    const factor = key === '+' || key === '=' ? 0.84 : 1.18;
    const offset = rt.camera.position.clone().sub(rt.controls.target);
    const nextDist = THREE.MathUtils.clamp(
      offset.length() * factor,
      rt.controls.minDistance,
      rt.controls.maxDistance
    );
    offset.setLength(nextDist);
    rt.flyTo(rt.controls.target.clone().add(offset), rt.controls.target);
    setKbAnnouncement(key === '+' || key === '=' ? 'Zoomed in.' : 'Zoomed out.');
    return;
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    e.preventDefault();
    if (isSeatedView) {
      if (key === 'ArrowLeft') rt.seatedAnchor.pointerX = Math.max(-1, rt.seatedAnchor.pointerX - 0.25);
      if (key === 'ArrowRight') rt.seatedAnchor.pointerX = Math.min(1, rt.seatedAnchor.pointerX + 0.25);
      if (key === 'ArrowUp') rt.seatedAnchor.pointerY = Math.min(1, rt.seatedAnchor.pointerY + 0.25);
      if (key === 'ArrowDown') rt.seatedAnchor.pointerY = Math.max(-1, rt.seatedAnchor.pointerY - 0.25);
      rt.requestRender();
      return;
    }

    const offset = rt.camera.position.clone().sub(rt.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    if (key === 'ArrowLeft') spherical.theta += 0.16;
    if (key === 'ArrowRight') spherical.theta -= 0.16;
    if (key === 'ArrowUp') spherical.phi = Math.max(rt.controls.minPolarAngle, spherical.phi - 0.1);
    if (key === 'ArrowDown') spherical.phi = Math.min(rt.controls.maxPolarAngle, spherical.phi + 0.1);
    offset.setFromSpherical(spherical);
    rt.flyTo(rt.controls.target.clone().add(offset), rt.controls.target);
    onUserOrbit?.();
  }
}

export function hoverSeatMesh(
  rt: ViewportRuntime,
  mesh: THREE.Mesh | null
): void {
  const prev = rt.hoveredMesh;
  rt.hoveredMesh = mesh;
  if (prev) applySeatMeshState(prev, false);
  if (mesh) {
    const seat: SeatData = mesh.userData.seat;
    if (seat.status !== 'booked') {
      applySeatMeshState(mesh, true);
    }
  }
}
