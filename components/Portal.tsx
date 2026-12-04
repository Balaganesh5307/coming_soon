'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, ChromaticAberration, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { PORTAL_COLORS, TIMELINE_CONFIG } from '@/lib/timeline';
import {
  COMMON_QUAD_VERT,
  INNER_VORTEX_FRAG,
  PORTAL_RING_FRAG,
} from '@/lib/shaders';

export interface PortalState {
  lightningOpacity: number;  // Stage 2 & 3 (0.0s -> 1.6s)
  traceProgress: number;     // Stage 3 (0.8s -> 1.6s): 0 = burst, 1 = circle
  cameraShake: number;       // Stage 3 subtle < 3px shake
  ringOpacity: number;       // Stage 4 -> 6
  vortexAlpha: number;       // Stage 4 -> 6 (fades to 0 in Stage 6)
  nebulaMix: number;         // Stage 5 (2.2s -> 3.2s): 0 = green, 1 = nebula
  expandProgress: number;    // Stage 6 (3.2s -> 6.4s): 0 -> 1 (scale 1 -> 7)
  chromaticAmount: number;   // Stage 2 lightning chromatic aberration
  bloomIntensity: number;    // Bloom strength across stages
}

interface PortalProps {
  portalStateRef: React.MutableRefObject<PortalState>;
  reducedMotion: boolean;
  isMobile: boolean;
}

/* ==========================================================================
   Sub-component 1: Zero-Allocation Jagged Lightning (Stage 2 & 3)
   ========================================================================== */
const BOLTS = TIMELINE_CONFIG.LIGHTNING_BOLT_COUNT;
const SEGS_PER_BOLT = 8;
// 8 main segments + 4 branch segments per bolt = 12 line segments * 2 vertices * 3 floats
const TOTAL_SEGMENTS = BOLTS * (SEGS_PER_BOLT + 4);

function writeBoltSegments(arr: Float32Array, traceProgress: number) {
  const circleR = 0.6;
  let ptr = 0;

  for (let i = 0; i < BOLTS; i++) {
    const baseAngle = (i / BOLTS) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const nextAngle = baseAngle + (Math.PI * 2) / BOLTS + (Math.random() - 0.5) * 0.35;

    const burstR = 0.22 + Math.random() * 0.42;
    const bx0 = Math.cos(baseAngle) * 0.05;
    const by0 = Math.sin(baseAngle) * 0.05;
    const bx1 = Math.cos(baseAngle + (Math.random() - 0.5) * 0.6) * burstR;
    const by1 = Math.sin(baseAngle + (Math.random() - 0.5) * 0.6) * burstR;

    const wobble1 = 1 + (Math.random() - 0.5) * 0.14;
    const wobble2 = 1 + (Math.random() - 0.5) * 0.14;
    const cx0 = Math.cos(baseAngle) * circleR * wobble1;
    const cy0 = Math.sin(baseAngle) * circleR * wobble1;

    const crossInterior = i % 4 === 0 && traceProgress > 0.15;
    const cx1 = crossInterior
      ? Math.cos(baseAngle + Math.PI * 0.85) * circleR * 0.9
      : Math.cos(nextAngle) * circleR * wobble2;
    const cy1 = crossInterior
      ? Math.sin(baseAngle + Math.PI * 0.85) * circleR * 0.9
      : Math.sin(nextAngle) * circleR * wobble2;

    const sx = bx0 + (cx0 - bx0) * traceProgress;
    const sy = by0 + (cy0 - by0) * traceProgress;
    const ex = bx1 + (cx1 - bx1) * traceProgress;
    const ey = by1 + (cy1 - by1) * traceProgress;
    const jitterAmp = 0.18 - traceProgress * 0.06;

    let prevX = sx;
    let prevY = sy;
    let midX = sx;
    let midY = sy;

    for (let s = 1; s <= SEGS_PER_BOLT; s++) {
      const t = s / SEGS_PER_BOLT;
      const env = s === SEGS_PER_BOLT ? 0 : Math.sin(t * Math.PI);
      const nx = sx + (ex - sx) * t + (Math.random() - 0.5) * jitterAmp * env;
      const ny = sy + (ey - sy) * t + (Math.random() - 0.5) * jitterAmp * env;

      arr[ptr++] = prevX;
      arr[ptr++] = prevY;
      arr[ptr++] = 0;
      arr[ptr++] = nx;
      arr[ptr++] = ny;
      arr[ptr++] = 0;

      if (s === 4) {
        midX = nx;
        midY = ny;
      }
      prevX = nx;
      prevY = ny;
    }

    // 4-segment branch from midpoint
    const brEx = midX + (Math.random() - 0.5) * 0.28;
    const brEy = midY + (Math.random() - 0.5) * 0.28;
    let bpx = midX;
    let bpy = midY;
    for (let b = 1; b <= 4; b++) {
      const bt = b / 4;
      const benv = b === 4 ? 0 : Math.sin(bt * Math.PI);
      const bnx = midX + (brEx - midX) * bt + (Math.random() - 0.5) * 0.08 * benv;
      const bny = midY + (brEy - midY) * bt + (Math.random() - 0.5) * 0.08 * benv;
      arr[ptr++] = bpx;
      arr[ptr++] = bpy;
      arr[ptr++] = 0;
      arr[ptr++] = bnx;
      arr[ptr++] = bny;
      arr[ptr++] = 0;
      bpx = bnx;
      bpy = bny;
    }
  }
}

function Lightning({ portalStateRef }: { portalStateRef: React.MutableRefObject<PortalState> }) {
  const geoRef = useRef<THREE.BufferGeometry>(null);
  const matRef = useRef<THREE.LineBasicMaterial>(null);
  const accumRef = useRef(0);
  const initialPositions = useMemo(() => new Float32Array(TOTAL_SEGMENTS * 6), []);

  useFrame((_, delta) => {
    const pState = portalStateRef.current;
    const mat = matRef.current;
    const geo = geoRef.current;
    if (!mat || !geo) return;

    mat.opacity = pState.lightningOpacity;
    if (pState.lightningOpacity <= 0.01) return;

    accumRef.current += delta;
    if (accumRef.current >= 1 / TIMELINE_CONFIG.LIGHTNING_FPS) {
      accumRef.current = 0;
      const attr = geo.attributes.position as THREE.BufferAttribute;
      writeBoltSegments(attr.array as Float32Array, pState.traceProgress);
      attr.needsUpdate = true;
    }
  });

  return (
    <lineSegments position={[0, 0, 0.08]}>
      <bufferGeometry ref={geoRef}>
        <bufferAttribute attach="attributes-position" args={[initialPositions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial
        ref={matRef}
        color={PORTAL_COLORS.EMERALD}
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </lineSegments>
  );
}

/* ==========================================================================
   Sub-component 3: Procedural Polar-Coordinate Ring (Stage 4 & 6)
   ========================================================================== */
function Ring({ portalStateRef }: { portalStateRef: React.MutableRefObject<PortalState> }) {
  const shaderRef = useRef<THREE.ShaderMaterial>(null);
  const angleRef = useRef(0);
  const elapsedRef = useRef(0);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAngle: { value: 0 },
      uOpacity: { value: 0 },
      uExpand: { value: 0 },
    }),
    []
  );

  useFrame((_, delta) => {
    const pState = portalStateRef.current;
    const dt = Math.min(delta, 0.05);
    elapsedRef.current += dt;
    const speed =
      TIMELINE_CONFIG.PORTAL_ROT_SPEED_IDLE +
      (TIMELINE_CONFIG.PORTAL_ROT_SPEED_MAX - TIMELINE_CONFIG.PORTAL_ROT_SPEED_IDLE) *
        pState.expandProgress;
    angleRef.current += dt * speed;

    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value = elapsedRef.current;
      shaderRef.current.uniforms.uAngle.value = angleRef.current;
      shaderRef.current.uniforms.uOpacity.value = pState.ringOpacity;
      shaderRef.current.uniforms.uExpand.value = pState.expandProgress;
    }
  });

  return (
    <mesh position={[0, 0, 0.02]}>
      <planeGeometry args={[2.1, 2.1]} />
      <shaderMaterial
        ref={shaderRef}
        vertexShader={COMMON_QUAD_VERT}
        fragmentShader={PORTAL_RING_FRAG}
        uniforms={uniforms}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        transparent
      />
    </mesh>
  );
}

/* ==========================================================================
   Sub-component 4: 500-800 Instanced Tangential Spark Streaks
   ========================================================================== */
function createStreakPool(count: number) {
  const angles = new Float32Array(count);
  const radii = new Float32Array(count);
  const zPos = new Float32Array(count);
  const angVel = new Float32Array(count);
  const radialVel = new Float32Array(count);
  const life = new Float32Array(count);
  const maxLife = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color(PORTAL_COLORS.SPARK_CORE),
    new THREE.Color(PORTAL_COLORS.MINT_BRIGHT),
    new THREE.Color(PORTAL_COLORS.EMERALD),
    new THREE.Color(PORTAL_COLORS.DEEP_EMERALD),
    new THREE.Color(PORTAL_COLORS.GOLD_SPARK),
  ];

  for (let i = 0; i < count; i++) {
    const s1 = Math.sin(i * 12.9898 + 0.5) * 43758.5453;
    const s2 = Math.sin(i * 78.233 + 1.7) * 24634.6345;
    const s3 = Math.sin(i * 39.425 + 2.9) * 19532.1234;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);

    // Bias angles slightly toward the "wind" side (~0.85 rad)
    const rawAngle = r1 * Math.PI * 2;
    angles[i] = r3 > 0.6 ? 0.85 + (r1 - 0.5) * 1.4 : rawAngle;
    radii[i] = 0.56 + r2 * 0.14;
    zPos[i] = (r3 - 0.5) * 0.08;
    angVel[i] = 0.75 + r2 * 1.25;
    radialVel[i] = 0.08 + r3 * 0.24;
    maxLife[i] = 0.8 + r2 * 1.1;
    life[i] = r1 * maxLife[i];

    // Mostly mint-to-emerald, rare pale gold
    const c = r1 > 0.94 ? palette[4] : palette[Math.floor(r2 * 4) % 4];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  return { angles, radii, zPos, angVel, radialVel, life, maxLife, colors };
}

function SparkStreaks({
  portalStateRef,
  isMobile,
}: {
  portalStateRef: React.MutableRefObject<PortalState>;
  isMobile: boolean;
}) {
  const sparkCount = isMobile
    ? TIMELINE_CONFIG.SPARK_STREAKS_MOBILE
    : TIMELINE_CONFIG.SPARK_STREAKS_DESKTOP;

  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const poolRef = useRef<ReturnType<typeof createStreakPool> | null>(null);
  const dummyRef = useRef(new THREE.Object3D());

  useEffect(() => {
    const pool = createStreakPool(sparkCount);
    poolRef.current = pool;
    const mesh = meshRef.current;
    if (mesh) {
      const col = new THREE.Color();
      for (let i = 0; i < sparkCount; i++) {
        col.setRGB(pool.colors[i * 3], pool.colors[i * 3 + 1], pool.colors[i * 3 + 2]);
        mesh.setColorAt(i, col);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [sparkCount]);

  useFrame((_, delta) => {
    const pState = portalStateRef.current;
    const mesh = meshRef.current;
    const pool = poolRef.current;
    if (!mesh || !pool) return;

    const visibleAlpha = Math.max(pState.ringOpacity, pState.traceProgress * 0.85);
    if (matRef.current) {
      matRef.current.opacity = visibleAlpha * 0.92;
    }
    if (visibleAlpha <= 0.01) return;

    const dt = Math.min(delta, 0.05);
    const speedBoost = 1 + pState.expandProgress * 2.2;
    const dummy = dummyRef.current;

    for (let i = 0; i < sparkCount; i++) {
      pool.life[i] += dt;
      if (pool.life[i] >= pool.maxLife[i]) {
        pool.life[i] = 0;
        pool.radii[i] = 0.56 + (i % 7) * 0.018;
        pool.zPos[i] = ((i % 5) - 2) * 0.015;
      }

      pool.angles[i] += dt * pool.angVel[i] * speedBoost;
      pool.radii[i] += dt * pool.radialVel[i] * speedBoost;

      // In Stage 6, sparks also fly along +Z toward the camera
      if (pState.expandProgress > 0.01) {
        pool.zPos[i] += dt * (0.4 + pool.radialVel[i] * 2.2) * pState.expandProgress;
      }

      const a = pool.angles[i];
      const r = pool.radii[i];
      const vx = -Math.sin(a) * pool.angVel[i] * r + Math.cos(a) * pool.radialVel[i];
      const vy = Math.cos(a) * pool.angVel[i] * r + Math.sin(a) * pool.radialVel[i];
      const velAngle = Math.atan2(vy, vx) - Math.PI / 2;
      const lifeFade = Math.sin((pool.life[i] / pool.maxLife[i]) * Math.PI);
      const streakLen = (0.8 + speedBoost * 0.7) * lifeFade;

      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, pool.zPos[i]);
      dummy.rotation.set(0, 0, velAngle);
      dummy.scale.set(0.85 * lifeFade, Math.max(0.05, streakLen), 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, sparkCount]}>
      <planeGeometry args={[0.011, 0.095]} />
      <meshBasicMaterial
        ref={matRef}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        transparent
        opacity={0}
      />
    </instancedMesh>
  );
}

/* ==========================================================================
   Sub-component 5: Inner Dark-Green Vortex -> Deep-Space Nebula (Stage 4 & 5)
   ========================================================================== */
function InnerVortex({ portalStateRef }: { portalStateRef: React.MutableRefObject<PortalState> }) {
  const shaderRef = useRef<THREE.ShaderMaterial>(null);
  const elapsedRef = useRef(0);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uNebulaMix: { value: 0 },
      uAlpha: { value: 0 },
    }),
    []
  );

  useFrame((_, delta) => {
    const pState = portalStateRef.current;
    elapsedRef.current += Math.min(delta, 0.05);
    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value = elapsedRef.current;
      shaderRef.current.uniforms.uNebulaMix.value = pState.nebulaMix;
      shaderRef.current.uniforms.uAlpha.value = pState.vortexAlpha;
    }
  });

  return (
    <mesh position={[0, 0, -0.02]}>
      <circleGeometry args={[0.61, 64]} />
      <shaderMaterial
        ref={shaderRef}
        vertexShader={COMMON_QUAD_VERT}
        fragmentShader={INNER_VORTEX_FRAG}
        uniforms={uniforms}
        depthWrite={false}
        transparent
      />
    </mesh>
  );
}

/* ==========================================================================
   Master 3D Scene & Post-Processing
   ========================================================================== */
const INITIAL_CHROMA_OFFSET = new THREE.Vector2(0, 0);

function PortalScene({
  portalStateRef,
  isMobile,
}: {
  portalStateRef: React.MutableRefObject<PortalState>;
  isMobile: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const elapsedRef = useRef(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chromaEffectRef = useRef<any>(null);
  const { viewport } = useThree();

  useEffect(() => {
    if (isMobile) return;
    const onMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 0.14;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 0.14;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [isMobile]);

  useFrame((state, delta) => {
    const pState = portalStateRef.current;
    elapsedRef.current += Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const minDim = Math.min(viewport.width, viewport.height);

    // Portal diameter ~40% of smaller viewport side at base scale 1.0 -> expands to 7.0
    const baseScale = minDim * TIMELINE_CONFIG.PORTAL_BASE_DIAMETER_VH * 0.85;
    const expandScale =
      TIMELINE_CONFIG.PORTAL_SCALE_START +
      (TIMELINE_CONFIG.PORTAL_SCALE_END - TIMELINE_CONFIG.PORTAL_SCALE_START) *
        pState.expandProgress;

    // 10 deg initial tilt easing to 0 as portal expands + subtle wobble
    const tiltRad =
      THREE.MathUtils.degToRad(TIMELINE_CONFIG.PORTAL_TILT_DEG) * (1 - pState.expandProgress);
    const wobbleX = Math.sin(t * 1.6) * 0.035 * (1 - pState.expandProgress);
    const wobbleY = Math.cos(t * 1.3) * 0.035 * (1 - pState.expandProgress);

    if (groupRef.current) {
      groupRef.current.scale.setScalar(baseScale * expandScale);
      groupRef.current.rotation.x = tiltRad + wobbleX - mouseRef.current.y * (1 - pState.expandProgress);
      groupRef.current.rotation.y = -tiltRad * 0.75 + wobbleY + mouseRef.current.x * (1 - pState.expandProgress);
    }

    // Subtle Stage 3 camera shake (< 3px equivalent) + Stage 6 gentle dolly forward
    const shakeX = Math.sin(t * 42) * pState.cameraShake * 0.015;
    const shakeY = Math.cos(t * 37) * pState.cameraShake * 0.015;
    const dollyZ = 5.0 - 1.9 * pState.expandProgress;
    state.camera.position.set(shakeX, shakeY, dollyZ);

    if (chromaEffectRef.current?.offset) {
      chromaEffectRef.current.offset.set(
        pState.chromaticAmount * 0.003,
        pState.chromaticAmount * 0.002
      );
    }
  });

  return (
    <>
      <group ref={groupRef}>
        <InnerVortex portalStateRef={portalStateRef} />
        <Lightning portalStateRef={portalStateRef} />
        <Ring portalStateRef={portalStateRef} />
        <SparkStreaks portalStateRef={portalStateRef} isMobile={isMobile} />
      </group>

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={0.2} intensity={1.35} radius={0.72} />
        <ChromaticAberration
          ref={chromaEffectRef}
          offset={INITIAL_CHROMA_OFFSET}
          radialModulation={false}
          modulationOffset={0.15}
        />
        <Vignette eskil={false} offset={0.25} darkness={0.52} />
      </EffectComposer>
    </>
  );
}

/* ==========================================================================
   Portal Wrapper (WebGL + Pure CSS/GSAP Fallback)
   ========================================================================== */
export default function Portal({ portalStateRef, reducedMotion, isMobile }: PortalProps) {
  const [webglSupported] = useState(() => {
    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        testCanvas.getContext('experimental-webgl');
      return Boolean(gl);
    } catch {
      return false;
    }
  });
  const [isTabHidden, setIsTabHidden] = useState(false);

  useEffect(() => {
    const onVis = () => setIsTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  if (reducedMotion) {
    return null;
  }

  return (
    <div className="portal-layer" aria-hidden="true">
      {webglSupported ? (
        <div className="portal-canvas-wrap">
          <Canvas
            dpr={isMobile ? [1, 1.5] : [1, 2]}
            frameloop={isTabHidden ? 'never' : 'always'}
            camera={{ position: [0, 0, 5.0], fov: 45 }}
            gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
          >
            <PortalScene portalStateRef={portalStateRef} isMobile={isMobile} />
          </Canvas>
        </div>
      ) : (
        /* Pure CSS Procedural Gradient Fallback (No Portal Images) */
        <div className="portal-css-fallback">
          <div className="portal-css-ring" />
        </div>
      )}
    </div>
  );
}
