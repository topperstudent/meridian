import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EventItem, VenueLocationOption } from '../data/events';
import { formatINR, type SeatData } from '../utils/bookingLogic';
import { animateDynamicSeats, applySeatMeshState, buildVenueScene } from './venueBuilders';
import ViewportOverlays from './ViewportOverlays';
import {
  computeSectionFocusCamera,
  enterSeatedEyeView,
  handleViewportKeyInput,
  hideTooltipElement,
  isSoftwareGl,
  projectSeatTooltip,
  showTooltipAtClientPoint,
  syncTooltipContent,
  type TooltipRefs,
  type ViewportRuntime,
} from './viewportControls';

export interface CameraCommand {
  mode: 'overview' | 'front' | 'reset' | 'section' | 'seat' | 'zoomIn' | 'zoomOut';
  seatId?: string;
  tierKey?: string;
  seq: number;
}

interface VenueViewportProps {
  event: EventItem;
  venueChoice?: VenueLocationOption;
  seats: SeatData[];
  cameraCommand: CameraCommand;
  qualityMode?: 'hd' | 'eco';
  presentationMode?: 'crowd' | 'seats';
  onToggleSeat: (seatId: string) => void;
  onUserOrbit?: () => void;
  onSceneReady?: () => void;
  onWebGLError?: (reason: string) => void;
}

/** Interactive Three.js 3D stadium, arena, or cinema viewport with pointer & keyboard controls. */
export default function VenueViewport({
  event,
  venueChoice,
  seats,
  cameraCommand,
  qualityMode = 'hd',
  presentationMode = 'crowd',
  onToggleSeat,
  onUserOrbit,
  onSceneReady,
  onWebGLError,
}: VenueViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipIdRef = useRef<HTMLSpanElement | null>(null);
  const tooltipPriceRef = useRef<HTMLSpanElement | null>(null);
  const tooltipSectionRef = useRef<HTMLSpanElement | null>(null);
  const tooltipStatusRef = useRef<HTMLSpanElement | null>(null);

  const onToggleSeatRef = useRef(onToggleSeat);
  onToggleSeatRef.current = onToggleSeat;
  const onUserOrbitRef = useRef(onUserOrbit);
  onUserOrbitRef.current = onUserOrbit;
  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;
  const onWebGLErrorRef = useRef(onWebGLError);
  onWebGLErrorRef.current = onWebGLError;

  const isSeatedViewRef = useRef(false);
  const [kbAnnouncement, setKbAnnouncement] = useState('');
  const [kbFocusedSeatId, setKbFocusedSeatId] = useState<string | null>(null);
  const [kbHintVisible, setKbHintVisible] = useState(false);

  const runtimeRef = useRef<ViewportRuntime | null>(null);

  const getTooltipRefs = (): TooltipRefs => ({
    container: tooltipRef.current,
    id: tooltipIdRef.current,
    price: tooltipPriceRef.current,
    section: tooltipSectionRef.current,
    status: tooltipStatusRef.current,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const getTargetDpr = () =>
      isSoftwareGl || qualityModeRef.current === 'eco'
        ? 1
        : Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 2 : 2.25);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04060c);
    scene.fog = new THREE.FogExp2(0x04060c, 0.0038);

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.2, 240);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(getTargetDpr());
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.78;
      renderer.shadowMap.enabled = !isSoftwareGl && !isCoarsePointer;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.touchAction = 'none';
      mount.appendChild(renderer.domElement);
    } catch {
      onWebGLErrorRef.current?.(
        '3D WebGL acceleration is unavailable on this browser. Switched to the interactive 2D seat map.'
      );
      return;
    }

    let pmremGen: THREE.PMREMGenerator | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      try {
        pmremGen = new THREE.PMREMGenerator(renderer);
        roomEnv = new RoomEnvironment();
        envRT = pmremGen.fromScene(roomEnv, 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.42;
        roomEnv.dispose();
        roomEnv = null;
      } catch {
        roomEnv?.dispose();
        envRT?.dispose();
        pmremGen?.dispose();
        pmremGen = null;
        envRT = null;
      }
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onWebGLErrorRef.current?.(
        '3D graphics context was interrupted. Switched to the 2D interactive seat map so you can continue booking.'
      );
    };
    const handleContextRestored = () => {
      handleResize();
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl && !prefersReducedMotion;
    controls.dampingFactor = 0.065;
    controls.minDistance = 3.5;
    controls.maxDistance = 88;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;

    const camTransition = {
      active: false,
      targetPos: new THREE.Vector3(),
      targetLook: new THREE.Vector3(),
    };

    let frameId = 0;
    let timeoutId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastFrameTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) timeoutId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    }

    const seatedAnchor = {
      active: false,
      basePos: new THREE.Vector3(),
      baseLook: new THREE.Vector3(),
      enteredAt: 0,
      pointerX: 0,
      pointerY: 0,
      smoothPointerX: 0,
      smoothPointerY: 0,
    };

    const _forwardVec = new THREE.Vector3();
    const _rightVec = new THREE.Vector3();
    const _upVec = new THREE.Vector3();
    const _worldUp = new THREE.Vector3(0, 1, 0);
    const _swayPos = new THREE.Vector3();
    const _swayLook = new THREE.Vector3();

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;

      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;
        const nowSec = now * 0.001;

        if (camTransition.active) {
          const alpha = 1 - Math.exp(-6.5 * Math.max(dt, 0.016));
          camera.position.lerp(camTransition.targetPos, alpha);
          controls.target.lerp(camTransition.targetLook, alpha);
          if (
            camera.position.distanceTo(camTransition.targetPos) < 0.04 &&
            controls.target.distanceTo(camTransition.targetLook) < 0.04
          ) {
            camera.position.copy(camTransition.targetPos);
            controls.target.copy(camTransition.targetLook);
            camTransition.active = false;
          } else {
            renderDirty = true;
          }
        }

        if (isSeatedViewRef.current) {
          if (!camTransition.active && seatedAnchor.active && !prefersReducedMotion) {
            const ramp = Math.min(1, Math.max(0, (now - seatedAnchor.enteredAt) / 600));
            const dampAlpha = 1 - Math.exp(-5.0 * Math.max(dt, 0.016));
            seatedAnchor.smoothPointerX +=
              (seatedAnchor.pointerX - seatedAnchor.smoothPointerX) * dampAlpha;
            seatedAnchor.smoothPointerY +=
              (seatedAnchor.pointerY - seatedAnchor.smoothPointerY) * dampAlpha;

            _forwardVec.copy(seatedAnchor.baseLook).sub(seatedAnchor.basePos);
            const lookDist = Math.max(1, _forwardVec.length());
            _forwardVec.normalize();
            _rightVec.crossVectors(_forwardVec, _worldUp).normalize();
            _upVec.crossVectors(_rightVec, _forwardVec).normalize();

            const yawRad =
              (Math.sin(nowSec * 0.55) * 0.026 +
                Math.sin(nowSec * 0.23) * 0.012 +
                seatedAnchor.smoothPointerX * 0.065) *
              ramp;
            const pitchRad =
              (Math.sin(nowSec * 0.41 + 0.8) * 0.011 + seatedAnchor.smoothPointerY * 0.042) * ramp;

            _swayPos
              .copy(seatedAnchor.basePos)
              .addScaledVector(_upVec, Math.sin(nowSec * 1.15) * 0.011 * ramp)
              .addScaledVector(_rightVec, Math.sin(nowSec * 0.42) * 0.014 * ramp);
            _swayLook
              .copy(seatedAnchor.baseLook)
              .addScaledVector(_rightVec, lookDist * Math.tan(yawRad))
              .addScaledVector(_upVec, lookDist * Math.tan(pitchRad));

            camera.position.copy(_swayPos);
            camera.lookAt(_swayLook);
          } else {
            camera.lookAt(controls.target);
          }
        } else {
          if (controls.update() && controls.enableDamping) renderDirty = true;
        }

        const rtNow = runtimeRef.current;
        let seatsAnimating = false;
        if (rtNow?.venue && !prefersReducedMotion) {
          seatsAnimating = animateDynamicSeats(rtNow.venue.seatMeshes, rtNow.hoveredMesh, nowSec);
          rtNow.venue.animate?.(nowSec);
        }
        if (
          !isSoftwareGl &&
          !prefersReducedMotion &&
          (isSeatedViewRef.current || seatsAnimating || Boolean(rtNow?.venue?.animate))
        ) {
          renderDirty = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function flyTo(pos: THREE.Vector3, lookAt: THREE.Vector3) {
      if (isSoftwareGl || prefersReducedMotion) {
        camTransition.active = false;
        camera.position.copy(pos);
        controls.target.copy(lookAt);
        if (isSeatedViewRef.current) camera.lookAt(lookAt);
        else controls.update();
        requestRender();
        return;
      }
      camTransition.targetPos.copy(pos);
      camTransition.targetLook.copy(lookAt);
      camTransition.active = true;
      requestRender();
    }

    let orbitActive = false;
    let orbitMoved = false;

    controls.addEventListener('start', () => {
      if (isSeatedViewRef.current) return;
      orbitActive = true;
      orbitMoved = false;
      if (camTransition.active) camTransition.active = false;
      onUserOrbitRef.current?.();
    });
    controls.addEventListener('change', () => {
      if (orbitActive) orbitMoved = true;
      if (!isSeatedViewRef.current) requestRender();
    });
    controls.addEventListener('end', () => {
      orbitActive = false;
    });

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const activePointers = new Set<number>();
    let hadMultiTouch = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastRaycastTime = 0;

    function updatePointerNDC(clientX: number, clientY: number) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }

    const onPointerMove = (e: PointerEvent) => {
      const rt = runtimeRef.current;
      if (!rt || !rt.venue) return;
      const tipRefs = getTooltipRefs();

      if (isSeatedViewRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          seatedAnchor.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          seatedAnchor.pointerY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          requestRender();
        }
        if (rt.hoveredMesh) {
          const prev = rt.hoveredMesh;
          rt.hoveredMesh = null;
          applySeatMeshState(prev, false);
          requestRender();
        }
        hideTooltipElement(tipRefs);
        renderer.domElement.style.cursor = 'default';
        return;
      }

      const now = performance.now();
      if (rt.hoveredMesh) {
        showTooltipAtClientPoint(tipRefs, rt.hoveredMesh.userData.seat as SeatData, e.clientX, e.clientY);
      }
      if (now - lastRaycastTime < 28) return;
      lastRaycastTime = now;

      updatePointerNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(rt.venue.seatMeshes, false);
      const hitMesh = hits.length > 0 ? (hits[0].object as THREE.Mesh) : null;

      if (hitMesh !== rt.hoveredMesh) {
        const prev = rt.hoveredMesh;
        rt.hoveredMesh = hitMesh;
        if (prev) applySeatMeshState(prev, false);
        if (hitMesh) {
          const seat: SeatData = hitMesh.userData.seat;
          if (seat.status !== 'booked') {
            applySeatMeshState(hitMesh, true);
            renderer.domElement.style.cursor = 'pointer';
          } else {
            renderer.domElement.style.cursor = 'not-allowed';
          }
          showTooltipAtClientPoint(tipRefs, seat, e.clientX, e.clientY);
        } else {
          renderer.domElement.style.cursor = 'grab';
          hideTooltipElement(tipRefs);
        }
        requestRender();
      } else if (hitMesh) {
        showTooltipAtClientPoint(tipRefs, hitMesh.userData.seat as SeatData, e.clientX, e.clientY);
      }
    };

    const onPointerLeave = () => {
      const rt = runtimeRef.current;
      if (!rt) return;
      if (rt.hoveredMesh) {
        const prev = rt.hoveredMesh;
        rt.hoveredMesh = null;
        applySeatMeshState(prev, false);
        requestRender();
      }
      renderer.domElement.style.cursor = 'default';
      hideTooltipElement(getTooltipRefs());
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        hadMultiTouch = true;
        hideTooltipElement(getTooltipRefs());
        return;
      }
      if (isSeatedViewRef.current) return;
      orbitMoved = false;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      if (e.pointerType === 'touch') hideTooltipElement(getTooltipRefs());
      if (!runtimeRef.current?.hoveredMesh) renderer.domElement.style.cursor = 'grabbing';
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      const rt = runtimeRef.current;
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      const tapThreshold = e.pointerType === 'touch' ? 12 : 6;
      const isCleanSingleTap =
        e.isPrimary !== false &&
        !hadMultiTouch &&
        (!orbitMoved || dist <= tapThreshold) &&
        activePointers.size === 0 &&
        dist <= tapThreshold;

      if (activePointers.size === 0) {
        hadMultiTouch = false;
        orbitMoved = false;
      }
      if (!rt || !rt.venue || isSeatedViewRef.current) return;

      if (isCleanSingleTap) {
        updatePointerNDC(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(rt.venue.seatMeshes, false);
        if (hits.length > 0) {
          const seat: SeatData = hits[0].object.userData.seat;
          if (seat.status !== 'booked') onToggleSeatRef.current(seat.id);
        }
      }
      renderer.domElement.style.cursor = rt.hoveredMesh
        ? (rt.hoveredMesh.userData.seat as SeatData).status === 'booked'
          ? 'not-allowed'
          : 'pointer'
        : 'grab';
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        hadMultiTouch = false;
        orbitMoved = false;
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(getTargetDpr());
      requestRender();
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => handleResize()) : null;
    resizeObserver?.observe(mount);

    runtimeRef.current = {
      scene,
      camera,
      renderer,
      controls,
      venue: null,
      hoveredMesh: null,
      seatedAnchor,
      requestRender,
      flyTo,
    };

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (runtimeRef.current?.venue) {
        scene.remove(runtimeRef.current.venue.root);
        runtimeRef.current.venue.dispose();
      }
      scene.environment = null;
      envRT?.dispose();
      pmremGen?.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      runtimeRef.current = null;
    };
  }, []);

  const latestSeatsRef = useRef(seats);
  latestSeatsRef.current = seats;
  const latestVenueChoiceRef = useRef(venueChoice);
  latestVenueChoiceRef.current = venueChoice;
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;
  const presentationModeRef = useRef(presentationMode);
  presentationModeRef.current = presentationMode;

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;

    isSeatedViewRef.current = false;
    rt.seatedAnchor.active = false;
    rt.controls.enabled = true;

    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    rt.renderer.setPixelRatio(
      isSoftwareGl || qualityMode === 'eco'
        ? 1
        : Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 2 : 2.25)
    );
    rt.renderer.shadowMap.enabled = !isSoftwareGl && !isCoarsePointer && qualityMode === 'hd';

    if (rt.venue) {
      rt.scene.remove(rt.venue.root);
      rt.venue.dispose();
      rt.venue = null;
      rt.hoveredMesh = null;
    }

    if (event.venueType === 'cricket') {
      rt.scene.background = new THREE.Color(0x3ea6ee);
      rt.scene.fog = new THREE.FogExp2(0x7cc4f8, 0.0014);
      rt.renderer.toneMappingExposure = 1.04;
    } else if (event.venueType === 'football' || event.venueType === 'tennis') {
      rt.scene.background = new THREE.Color(0x091630);
      rt.scene.fog = new THREE.FogExp2(0x0d2147, 0.0022);
      rt.renderer.toneMappingExposure = 1.02;
    } else {
      rt.scene.background = new THREE.Color(0x070c18);
      rt.scene.fog = new THREE.FogExp2(0x091022, 0.003);
      rt.renderer.toneMappingExposure = 0.96;
    }

    const built = buildVenueScene(
      event,
      latestSeatsRef.current,
      isSoftwareGl,
      rt.renderer.capabilities.getMaxAnisotropy(),
      () => rt.requestRender(),
      latestVenueChoiceRef.current,
      qualityMode,
      presentationModeRef.current
    );
    rt.scene.add(built.root);
    rt.venue = built;

    rt.camera.position.copy(built.presets.overview.position);
    rt.controls.target.copy(built.presets.overview.target);
    rt.controls.update();

    if (!isSoftwareGl) rt.renderer.compile(rt.scene, rt.camera);
    rt.requestRender();
    onSceneReadyRef.current?.();
  }, [event, venueChoice?.id, qualityMode]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt?.venue?.setPresentationMode) return;
    rt.venue.setPresentationMode(presentationMode);
    rt.requestRender();
  }, [presentationMode]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !rt.venue) return;

    for (const seat of seats) {
      const mesh = rt.venue.seatsById.get(seat.id);
      if (mesh) {
        mesh.userData.seat = seat;
        const isHovered = rt.hoveredMesh === mesh;
        applySeatMeshState(mesh, isHovered);
        if (isHovered) syncTooltipContent(getTooltipRefs(), seat);
      }
    }
    rt.requestRender();
  }, [seats]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !rt.venue || cameraCommand.seq === 0) return;

    if (cameraCommand.mode === 'overview' || cameraCommand.mode === 'reset') {
      isSeatedViewRef.current = false;
      rt.seatedAnchor.active = false;
      rt.controls.enabled = true;
      rt.flyTo(rt.venue.presets.overview.position, rt.venue.presets.overview.target);
    } else if (cameraCommand.mode === 'front') {
      isSeatedViewRef.current = false;
      rt.seatedAnchor.active = false;
      rt.controls.enabled = true;
      rt.flyTo(rt.venue.presets.front.position, rt.venue.presets.front.target);
    } else if (cameraCommand.mode === 'section' && cameraCommand.tierKey) {
      const target = computeSectionFocusCamera(rt.venue.seatMeshes, cameraCommand.tierKey);
      if (!target) return;
      isSeatedViewRef.current = false;
      rt.seatedAnchor.active = false;
      rt.controls.enabled = true;
      rt.flyTo(target.camPos, target.targetPos);
    } else if (cameraCommand.mode === 'zoomIn' || cameraCommand.mode === 'zoomOut') {
      if (isSeatedViewRef.current) return;
      const offset = rt.camera.position.clone().sub(rt.controls.target);
      const factor = cameraCommand.mode === 'zoomIn' ? 0.78 : 1.25;
      const nextDist = THREE.MathUtils.clamp(
        offset.length() * factor,
        rt.controls.minDistance,
        rt.controls.maxDistance
      );
      offset.setLength(nextDist);
      rt.flyTo(rt.controls.target.clone().add(offset), rt.controls.target);
    } else if (cameraCommand.mode === 'seat' && cameraCommand.seatId) {
      const mesh = rt.venue.seatsById.get(cameraCommand.seatId);
      if (!mesh) return;
      isSeatedViewRef.current = true;
      enterSeatedEyeView(rt, mesh.userData.seat as SeatData);
    }
  }, [cameraCommand]);

  const focusSeatByStep = useCallback(
    (direction: 1 | -1) => {
      const rt = runtimeRef.current;
      if (!rt || !rt.venue) return;
      const selectable = latestSeatsRef.current.filter((s) => s.status !== 'booked');
      if (selectable.length === 0) {
        setKbAnnouncement('No available seats left in this showtime.');
        return;
      }

      const currentIdx = kbFocusedSeatId
        ? selectable.findIndex((s) => s.id === kbFocusedSeatId)
        : -1;
      const nextIdx =
        currentIdx === -1
          ? direction === 1
            ? 0
            : selectable.length - 1
          : (currentIdx + direction + selectable.length) % selectable.length;

      const targetSeat = selectable[nextIdx];
      const targetMesh = rt.venue.seatsById.get(targetSeat.id);
      if (!targetMesh) return;

      if (rt.hoveredMesh && rt.hoveredMesh !== targetMesh) {
        applySeatMeshState(rt.hoveredMesh, false);
      }
      rt.hoveredMesh = targetMesh;
      applySeatMeshState(targetMesh, true);
      setKbFocusedSeatId(targetSeat.id);
      projectSeatTooltip(rt, getTooltipRefs(), targetSeat);
      rt.requestRender();
      setKbAnnouncement(
        `Focused seat ${targetSeat.id}, ${targetSeat.section}, ${formatINR(targetSeat.price)}, ${
          targetSeat.status === 'selected' ? 'Selected' : 'Available'
        }. Press Enter to ${targetSeat.status === 'selected' ? 'remove' : 'select'}.`
      );
    },
    [kbFocusedSeatId]
  );

  const handleCanvasKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      handleViewportKeyInput({
        e,
        rt,
        seats: latestSeatsRef.current,
        kbFocusedSeatId,
        isSeatedView: isSeatedViewRef.current,
        setIsSeatedView: (val) => {
          isSeatedViewRef.current = val;
        },
        focusSeatByStep,
        onToggleSeat: (sid) => onToggleSeatRef.current(sid),
        onUserOrbit: () => onUserOrbitRef.current?.(),
        setKbAnnouncement,
        setKbHintVisible,
      });
    },
    [focusSeatByStep, kbFocusedSeatId]
  );

  return (
    <div className="relative w-full h-full select-none">
      <div
        ref={mountRef}
        data-testid="arena-viewport"
        tabIndex={0}
        role="region"
        aria-label={`Interactive 3D venue seat map for ${event.title}. Use arrow keys to orbit, bracket keys to cycle seats, Enter to select, V for seat view, plus or minus to zoom, or R to reset.`}
        onKeyDown={handleCanvasKeyDown}
        onPointerDown={() => setKbHintVisible(false)}
        onBlur={() => {
          setKbHintVisible(false);
          if (tooltipRef.current && kbFocusedSeatId) {
            hideTooltipElement(getTooltipRefs());
          }
        }}
        className="w-full h-full focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-amber-400"
      />
      <ViewportOverlays
        kbAnnouncement={kbAnnouncement}
        kbHintVisible={kbHintVisible}
        tooltipRef={tooltipRef}
        tooltipIdRef={tooltipIdRef}
        tooltipPriceRef={tooltipPriceRef}
        tooltipSectionRef={tooltipSectionRef}
        tooltipStatusRef={tooltipStatusRef}
      />
    </div>
  );
}
