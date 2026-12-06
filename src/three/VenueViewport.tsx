import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EventItem, VenueLocationOption } from '../data/events';
import { formatINR, type SeatData } from '../utils/bookingLogic';
import {
  animateDynamicSeats,
  applySeatMeshState,
  buildVenueScene,
  type BuiltVenueScene,
} from './venueBuilders';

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
  onToggleSeat: (seatId: string) => void;
  onUserOrbit?: () => void;
  onSceneReady?: () => void;
  onWebGLError?: (reason: string) => void;
}

const isSoftwareGl = (() => {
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

export default function VenueViewport({
  event,
  venueChoice,
  seats,
  cameraCommand,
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

  const runtimeRef = useRef<{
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
  } | null>(null);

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
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a12);
    scene.fog = new THREE.FogExp2(0x070a12, 0.008);

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.2, 240);
    let renderer: THREE.WebGLRenderer;
    let envTex: THREE.Texture;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isCoarsePointer,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(getTargetDpr());
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = !isSoftwareGl && !isCoarsePointer;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.touchAction = 'none';
      mount.appendChild(renderer.domElement);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();
    } catch {
      onWebGLErrorRef.current?.(
        '3D WebGL acceleration is unavailable on this browser. Switched to the interactive 2D seat map.'
      );
      return;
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
        timeoutId = window.setTimeout(cb, 16);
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
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 16);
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

          const posDist = camera.position.distanceTo(camTransition.targetPos);
          const tgtDist = controls.target.distanceTo(camTransition.targetLook);
          if (posDist < 0.04 && tgtDist < 0.04) {
            camera.position.copy(camTransition.targetPos);
            controls.target.copy(camTransition.targetLook);
            camTransition.active = false;
          } else {
            renderDirty = true;
          }
        }

        if (isSeatedViewRef.current) {
          if (!camTransition.active && seatedAnchor.active && !prefersReducedMotion) {
            // Subtle natural human breathing & neck micro-movement ("only a little")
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

            const breathY = Math.sin(nowSec * 1.15) * 0.011 * ramp;
            const swayX = Math.sin(nowSec * 0.42) * 0.014 * ramp;
            const yawRad =
              (Math.sin(nowSec * 0.55) * 0.026 +
                Math.sin(nowSec * 0.23) * 0.012 +
                seatedAnchor.smoothPointerX * 0.065) *
              ramp;
            const pitchRad =
              (Math.sin(nowSec * 0.41 + 0.8) * 0.011 +
                seatedAnchor.smoothPointerY * 0.042) *
              ramp;

            _swayPos
              .copy(seatedAnchor.basePos)
              .addScaledVector(_upVec, breathY)
              .addScaledVector(_rightVec, swayX);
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
          const controlsChanged = controls.update();
          if (controlsChanged && controls.enableDamping) {
            renderDirty = true;
          }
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
        if (isSeatedViewRef.current) {
          camera.lookAt(lookAt);
        } else {
          controls.update();
        }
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
      if (camTransition.active) {
        camTransition.active = false;
      }
      onUserOrbitRef.current?.();
    });

    controls.addEventListener('change', () => {
      if (orbitActive) {
        orbitMoved = true;
      }
      if (!isSeatedViewRef.current) {
        requestRender();
      }
    });

    controls.addEventListener('end', () => {
      orbitActive = false;
    });

    // Raycasting, Multi-touch Disambiguation & Tooltip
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

    function syncTooltipContent(seat: SeatData) {
      if (tooltipIdRef.current) tooltipIdRef.current.textContent = seat.id;
      if (tooltipPriceRef.current) tooltipPriceRef.current.textContent = formatINR(seat.price);
      if (tooltipSectionRef.current) tooltipSectionRef.current.textContent = seat.section;
      if (tooltipStatusRef.current) {
        if (seat.status === 'selected') {
          tooltipStatusRef.current.textContent = 'Selected';
          tooltipStatusRef.current.className = 'text-amber-600 font-bold';
        } else if (seat.status === 'booked') {
          tooltipStatusRef.current.textContent = 'Booked';
          tooltipStatusRef.current.className = 'text-rose-600 font-bold';
        } else {
          tooltipStatusRef.current.textContent = 'Available';
          tooltipStatusRef.current.className = 'text-sky-600 font-semibold';
        }
      }
    }

    function showTooltip(mesh: THREE.Mesh, clientX: number, clientY: number) {
      const tip = tooltipRef.current;
      if (!tip) return;
      const seat: SeatData = mesh.userData.seat;
      syncTooltipContent(seat);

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

    function hideTooltip() {
      const tip = tooltipRef.current;
      if (!tip) return;
      tip.style.opacity = '0';
      tip.setAttribute('aria-hidden', 'true');
    }

    const onPointerMove = (e: PointerEvent) => {
      const rt = runtimeRef.current;
      if (!rt || !rt.venue) return;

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
        hideTooltip();
        renderer.domElement.style.cursor = 'default';
        return;
      }

      const now = performance.now();
      if (rt.hoveredMesh) {
        showTooltip(rt.hoveredMesh, e.clientX, e.clientY);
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
          showTooltip(hitMesh, e.clientX, e.clientY);
        } else {
          renderer.domElement.style.cursor = 'grab';
          hideTooltip();
        }
        requestRender();
      } else if (hitMesh) {
        showTooltip(hitMesh, e.clientX, e.clientY);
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
      hideTooltip();
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        hadMultiTouch = true;
        hideTooltip();
        return;
      }
      if (isSeatedViewRef.current) return;
      orbitMoved = false;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      if (e.pointerType === 'touch') {
        hideTooltip();
      }
      if (!runtimeRef.current?.hoveredMesh) {
        renderer.domElement.style.cursor = 'grabbing';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      const rt = runtimeRef.current;

      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      const isCleanSingleTap =
        e.isPrimary !== false &&
        !hadMultiTouch &&
        !orbitMoved &&
        activePointers.size === 0 &&
        dist <= 6;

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
          const mesh = hits[0].object as THREE.Mesh;
          const seat: SeatData = mesh.userData.seat;
          if (seat.status !== 'booked') {
            onToggleSeatRef.current(seat.id);
          }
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
      envTex.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      runtimeRef.current = null;
    };
  }, []);

  const latestSeatsRef = useRef(seats);
  latestSeatsRef.current = seats;
  const latestVenueChoiceRef = useRef(venueChoice);
  latestVenueChoiceRef.current = venueChoice;

  // Build / rebuild 3D venue architecture when event or selected venue changes
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;

    isSeatedViewRef.current = false;
    rt.seatedAnchor.active = false;
    rt.controls.enabled = true;

    if (rt.venue) {
      rt.scene.remove(rt.venue.root);
      rt.venue.dispose();
      rt.venue = null;
      rt.hoveredMesh = null;
    }

    const built = buildVenueScene(
      event,
      latestSeatsRef.current,
      isSoftwareGl,
      rt.renderer.capabilities.getMaxAnisotropy(),
      () => rt.requestRender(),
      latestVenueChoiceRef.current
    );
    rt.scene.add(built.root);
    rt.venue = built;

    rt.camera.position.copy(built.presets.overview.position);
    rt.controls.target.copy(built.presets.overview.target);
    rt.controls.update();

    if (!isSoftwareGl) {
      rt.renderer.compile(rt.scene, rt.camera);
    }
    rt.requestRender();
    onSceneReadyRef.current?.();
  }, [event, venueChoice?.id]);

  // Sync seat statuses cleanly without rebuilding 3D geometry
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !rt.venue) return;

    for (const seat of seats) {
      const mesh = rt.venue.seatsById.get(seat.id);
      if (mesh) {
        mesh.userData.seat = seat;
        const isHovered = rt.hoveredMesh === mesh;
        applySeatMeshState(mesh, isHovered);
        if (isHovered && tooltipStatusRef.current) {
          if (seat.status === 'selected') {
            tooltipStatusRef.current.textContent = 'Selected';
            tooltipStatusRef.current.className = 'text-amber-600 font-bold';
          } else if (seat.status === 'booked') {
            tooltipStatusRef.current.textContent = 'Booked';
            tooltipStatusRef.current.className = 'text-rose-600 font-bold';
          } else {
            tooltipStatusRef.current.textContent = 'Available';
            tooltipStatusRef.current.className = 'text-sky-600 font-semibold';
          }
        }
      }
    }
    rt.requestRender();
  }, [seats]);

  // Handle smooth camera presets, zoom buttons, & steady human-eye seat POV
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
      const matching = rt.venue.seatMeshes
        .map((m) => m.userData.seat as SeatData)
        .filter((s) => s.tierKey === cameraCommand.tierKey);
      if (matching.length === 0) return;

      // Group by section name and focus the primary/frontmost stand so 4-sided bowls don't cancel out at (0,0,0)
      const bySection = new Map<string, SeatData[]>();
      for (const s of matching) {
        const list = bySection.get(s.section) ?? [];
        list.push(s);
        bySection.set(s.section, list);
      }
      const sections = Array.from(bySection.values());
      const focusCluster =
        sections.find((list) => list.some((s) => s.z >= 0)) ?? sections[0];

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
      if (forwardDir.lengthSq() < 0.01) {
        forwardDir.set(0, 0, -1);
      } else {
        forwardDir.normalize();
      }

      const camPos = centroid
        .clone()
        .addScaledVector(forwardDir, -7.8)
        .add(new THREE.Vector3(0, 5.2, 0));
      const targetPos = centroid.clone().lerp(lookAvg, 0.35);

      isSeatedViewRef.current = false;
      rt.seatedAnchor.active = false;
      rt.controls.enabled = true;
      rt.flyTo(camPos, targetPos);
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
      const nextPos = rt.controls.target.clone().add(offset);
      rt.flyTo(nextPos, rt.controls.target);
    } else if (cameraCommand.mode === 'seat' && cameraCommand.seatId) {
      const mesh = rt.venue.seatsById.get(cameraCommand.seatId);
      if (!mesh) return;
      const seat: SeatData = mesh.userData.seat;
      const lookVec = new THREE.Vector3(seat.lookAt[0], seat.lookAt[1], seat.lookAt[2]);
      const seatPos = new THREE.Vector3(seat.x, seat.baseY, seat.z);
      const forwardDir = lookVec.clone().sub(seatPos).normalize();
      const eyePos = seatPos.clone().addScaledVector(forwardDir, 0.36);
      eyePos.y = seat.baseY + 1.22;

      // Lock OrbitControls into human-eye seated POV with subtle natural neck micro-motion
      isSeatedViewRef.current = true;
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
  }, [cameraCommand]);

  const focusSeatByStep = useCallback((direction: 1 | -1) => {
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

    // Position tooltip over projected 3D seat coordinate
    const tip = tooltipRef.current;
    if (tip && tooltipIdRef.current && tooltipPriceRef.current && tooltipSectionRef.current && tooltipStatusRef.current) {
      tooltipIdRef.current.textContent = targetSeat.id;
      tooltipPriceRef.current.textContent = formatINR(targetSeat.price);
      tooltipSectionRef.current.textContent = targetSeat.section;
      tooltipStatusRef.current.textContent =
        targetSeat.status === 'selected' ? 'Selected' : 'Available';
      tooltipStatusRef.current.className =
        targetSeat.status === 'selected'
          ? 'text-amber-600 font-bold'
          : 'text-sky-600 font-semibold';

      const rect = rt.renderer.domElement.getBoundingClientRect();
      const projected = new THREE.Vector3(targetSeat.x, targetSeat.baseY + 0.65, targetSeat.z).project(
        rt.camera
      );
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

    rt.requestRender();
    setKbAnnouncement(
      `Focused seat ${targetSeat.id}, ${targetSeat.section}, ${formatINR(targetSeat.price)}, ${
        targetSeat.status === 'selected' ? 'Selected' : 'Available'
      }. Press Enter to ${targetSeat.status === 'selected' ? 'remove' : 'select'}.`
    );
  }, [kbFocusedSeatId]);

  const handleCanvasKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const rt = runtimeRef.current;
      if (!rt || !rt.venue) return;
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
          (kbFocusedSeatId
            ? latestSeatsRef.current.find((s) => s.id === kbFocusedSeatId)
            : undefined) ?? (rt.hoveredMesh?.userData.seat as SeatData | undefined);
        if (seat && seat.status !== 'booked') {
          e.preventDefault();
          const willSelect = seat.status !== 'selected';
          onToggleSeatRef.current(seat.id);
          setKbAnnouncement(
            `${willSelect ? 'Selected' : 'Removed'} seat ${seat.id}, ${seat.section}, ${formatINR(
              seat.price
            )}.`
          );
        }
        return;
      }

      if (key === 'v' || key === 'V') {
        const fallbackSeat =
          (kbFocusedSeatId
            ? latestSeatsRef.current.find((s) => s.id === kbFocusedSeatId)
            : undefined) ?? latestSeatsRef.current.find((s) => s.status === 'selected');
        if (fallbackSeat) {
          e.preventDefault();
          const lookVec = new THREE.Vector3(
            fallbackSeat.lookAt[0],
            fallbackSeat.lookAt[1],
            fallbackSeat.lookAt[2]
          );
          const seatPos = new THREE.Vector3(fallbackSeat.x, fallbackSeat.baseY, fallbackSeat.z);
          const forwardDir = lookVec.clone().sub(seatPos).normalize();
          const eyePos = seatPos.clone().addScaledVector(forwardDir, 0.36);
          eyePos.y = fallbackSeat.baseY + 1.22;

          isSeatedViewRef.current = true;
          rt.seatedAnchor.active = true;
          rt.seatedAnchor.basePos.copy(eyePos);
          rt.seatedAnchor.baseLook.copy(lookVec);
          rt.seatedAnchor.enteredAt = performance.now();
          rt.controls.enabled = false;
          rt.flyTo(eyePos, lookVec);
          setKbAnnouncement(
            `Entered eye-level 3D view from seat ${fallbackSeat.id}. Press R to return to overview.`
          );
        }
        return;
      }

      if (key === 'r' || key === 'R' || key === '0' || (key === 'Escape' && isSeatedViewRef.current)) {
        e.preventDefault();
        isSeatedViewRef.current = false;
        rt.seatedAnchor.active = false;
        rt.controls.enabled = true;
        rt.flyTo(rt.venue.presets.overview.position, rt.venue.presets.overview.target);
        setKbAnnouncement('Camera reset to full venue overview.');
        return;
      }

      if (key === '+' || key === '=' || key === '-' || key === '_') {
        if (isSeatedViewRef.current) return;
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

      if (
        key === 'ArrowLeft' ||
        key === 'ArrowRight' ||
        key === 'ArrowUp' ||
        key === 'ArrowDown'
      ) {
        e.preventDefault();
        if (isSeatedViewRef.current) {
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
        onUserOrbitRef.current?.();
      }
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
            tooltipRef.current.style.opacity = '0';
            tooltipRef.current.setAttribute('aria-hidden', 'true');
          }
        }}
        className="w-full h-full focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-amber-400"
      />
      <div role="status" aria-live="polite" className="sr-only">
        {kbAnnouncement}
      </div>
      {kbHintVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-4 bottom-24 z-30 hidden rounded-xl border border-amber-400/40 bg-[#0e1526]/95 px-3.5 py-2 text-[11px] font-medium text-slate-100 shadow-xl lg:block"
        >
          <span className="font-bold text-amber-300">Keyboard 3D:</span> Arrows orbit ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">[</kbd>/
          <kbd className="rounded bg-white/15 px-1 font-mono">]</kbd> cycle seats ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">Enter</kbd> select ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">V</kbd> eye view ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">+/-</kbd> zoom ·{' '}
          <kbd className="rounded bg-white/15 px-1 font-mono">R</kbd> reset
        </div>
      )}
      <div
        ref={tooltipRef}
        id="seat-tooltip"
        role="status"
        aria-hidden="true"
        className="fixed top-0 left-0 z-40 pointer-events-none opacity-0 min-w-[176px] rounded-xl bg-white/95 border border-slate-200 px-3.5 py-2.5 text-slate-900 shadow-2xl transition-opacity duration-150"
        style={{ transform: 'translate3d(-9999px, -9999px, 0)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <span
            ref={tooltipIdRef}
            id="tooltip-id"
            className="font-mono text-sm font-bold text-slate-950"
          >
            A1
          </span>
          <span
            ref={tooltipPriceRef}
            id="tooltip-price"
            className="font-mono text-sm font-bold text-rose-600 tabular-nums"
          >
            ₹350
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
          <span ref={tooltipSectionRef} id="tooltip-section">
            Section
          </span>
          <span aria-hidden="true">·</span>
          <span ref={tooltipStatusRef} id="tooltip-status">
            Available
          </span>
        </div>
      </div>
    </div>
  );
}
