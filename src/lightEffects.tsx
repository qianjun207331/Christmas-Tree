import { useMemo, useRef } from 'react';
import { extend, useFrame, useThree } from '@react-three/fiber';
import type { Object3DNode } from '@react-three/fiber';
import { shaderMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { MathUtils } from 'three';

const LIGHT_PARTICLE_COLORS = ['#42B8FF', '#A766FF', '#FF68C8'] as const;

const GlowParticleMaterial = shaderMaterial(
  { uTime: 0, uProgress: 0, uOrbit: 1 },
  `uniform float uTime;
  uniform float uProgress;
  uniform float uOrbit;
  attribute vec3 aScatter;
  attribute vec3 aColor;
  attribute vec3 aMotion;
  varying vec3 vColor;
  varying float vAlpha;

  float cubicInOut(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  void main() {
    float progress = clamp(uProgress, 0.0, 1.0);
    float eased = cubicInOut(progress);
    float phase = aMotion.x * 6.2831853;
    float speed = aMotion.y;
    vec3 target = position;

    // Tree particles orbit the cone; deer particles only hover in place.
    float orbitAngle = uTime * (0.1 + speed * 0.11) + phase * 0.08;
    float c = cos(orbitAngle);
    float s = sin(orbitAngle);
    target.xz = mat2(c, -s, s, c) * target.xz;

    float breathe = sin(uTime * (0.8 + speed * 1.15) + phase * 3.0);
    target *= 1.0 + uOrbit * breathe * 0.055;
    target.y += uOrbit * sin(uTime * (0.7 + speed) + phase * 2.0) * 0.24;
    target += (1.0 - uOrbit) * vec3(
      sin(uTime * (0.55 + speed) + phase) * 0.04,
      cos(uTime * (0.7 + speed * 0.8) + phase * 1.3) * 0.055,
      sin(uTime * (0.42 + speed) + phase * 0.7) * 0.03
    );

    float swirl = (1.0 - eased) * 3.2;
    vec3 scattered = aScatter;
    scattered.xz = mat2(cos(swirl), -sin(swirl), sin(swirl), cos(swirl)) * scattered.xz;
    vec3 transformed = mix(scattered, target, eased);

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    float twinkle = 0.58 + 0.42 * sin(uTime * (2.2 + speed * 2.6) + phase * 5.0);
    gl_PointSize = (140.0 * aMotion.z * (0.7 + 0.35 * twinkle)) / max(8.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;

    vColor = aColor;
    float fadeIn = smoothstep(0.16, 0.9, progress);
    vAlpha = fadeIn * (0.58 + 0.42 * twinkle);
  }`,
  `varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float distanceToCenter = length(centered);
    if (distanceToCenter > 0.5) discard;
    float core = pow(max(0.0, 1.0 - distanceToCenter * 2.0), 2.6);
    float halo = pow(max(0.0, 1.0 - distanceToCenter * 1.75), 1.5) * 0.55;
    float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
    gl_FragColor = vec4(vColor * (0.8 + core * 1.7), alpha);
  }`
);

extend({ GlowParticleMaterial });

type GlowParticleShader = InstanceType<typeof GlowParticleMaterial> & {
  uTime: number;
  uProgress: number;
  uOrbit: number;
};

declare module '@react-three/fiber' {
  interface ThreeElements {
    glowParticleMaterial: Object3DNode<GlowParticleShader, typeof GlowParticleMaterial>;
  }
}

const TREE_PARTICLE_COUNT = 2600;
const TREE_PARTICLE_COUNT_COMPACT = 1500;
const TREE_HEIGHT = 22;
const TREE_RADIUS = 9;

export const LightParticles = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<GlowParticleShader>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const progressRef = useRef(0);
  const palette = useMemo(() => LIGHT_PARTICLE_COLORS.map(color => new THREE.Color(color)), []);
  const width = useThree(state => state.size.width);
  const particleCount = width < 700 ? TREE_PARTICLE_COUNT_COMPACT : TREE_PARTICLE_COUNT;

  const { positions, scatterPositions, colors, motions } = useMemo(() => {
    const positions = new Float32Array(particleCount * 3);
    const scatterPositions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const motions = new Float32Array(particleCount * 3);

    for (let i = 0; i < particleCount; i++) {
      const offset = i * 3;
      const normalizedY = Math.pow(Math.random(), 0.92);
      const y = -TREE_HEIGHT / 2 + 0.2 + normalizedY * (TREE_HEIGHT - 0.8);
      const coneRadius = Math.max(0.18, TREE_RADIUS * (1 - normalizedY));
      // Every fourth particle drifts just outside the surface as a soft halo.
      const radiusFactor = i % 4 === 0 ? 1.1 + Math.random() * 0.38 : 0.9 + Math.random() * 0.18;
      const radius = coneRadius * radiusFactor + 0.16;
      const theta = Math.random() * Math.PI * 2;
      positions[offset] = Math.cos(theta) * radius;
      positions[offset + 1] = y;
      positions[offset + 2] = Math.sin(theta) * radius;

      const shellY = Math.random() * 2 - 1;
      const shellAngle = Math.random() * Math.PI * 2;
      const shellRadius = Math.sqrt(Math.max(0, 1 - shellY * shellY));
      const distance = 12 + Math.random() * 24;
      scatterPositions[offset] = Math.cos(shellAngle) * shellRadius * distance;
      scatterPositions[offset + 1] = shellY * distance * 0.72;
      scatterPositions[offset + 2] = Math.sin(shellAngle) * shellRadius * distance;

      const color = palette[i % palette.length];
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;

      motions[offset] = Math.random();
      motions[offset + 1] = Math.random();
      motions[offset + 2] = i % 31 === 0 ? 2.6 + Math.random() * 1.1 : 1.15 + Math.random() * 1.55;
    }

    return { positions, scatterPositions, colors, motions };
  }, [palette, particleCount]);

  useFrame((rootState, delta) => {
    const material = materialRef.current;
    if (!material) return;
    const target = state === 'FORMED' ? 1 : 0;
    progressRef.current = MathUtils.damp(progressRef.current, target, state === 'FORMED' ? 1.9 : 2.3, delta);
    material.uTime = rootState.clock.elapsedTime;
    material.uProgress = progressRef.current;
    material.uOrbit = 1;
    if (pointsRef.current) pointsRef.current.visible = progressRef.current > 0.004;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aScatter" args={[scatterPositions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
        <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
      </bufferGeometry>
      <glowParticleMaterial
        ref={materialRef}
        uOrbit={1}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
};

const FAIRY_LIGHT_COLORS = ['#FFD99B', '#FFF1D2', '#F3C56A', '#FFE3AD', '#B7DEFF'] as const;
const FAIRY_COLOR_PATTERN = [0, 1, 2, 0, 3, 1, 0, 2, 4, 1] as const;

export const FairyLights = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<GlowParticleShader>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const progressRef = useRef(0);
  const width = useThree(current => current.size.width);
  const count = width < 700 ? 190 : 330;
  const palette = useMemo(() => FAIRY_LIGHT_COLORS.map(color => new THREE.Color(color)), []);

  const { positions, scatterPositions, colors, motions } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const motions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      const surfaceSample = Math.random();
      const normalizedY = 1 - Math.sqrt(Math.max(0, 1 - surfaceSample));
      const targetY = -TREE_HEIGHT / 2 + 0.35 + normalizedY * (TREE_HEIGHT - 0.8);
      const coneRadius = TREE_RADIUS * (1 - normalizedY);
      const radius = coneRadius + 0.25 + Math.random() * 0.22;
      const theta = Math.random() * Math.PI * 2;
      positions[offset] = Math.cos(theta) * radius;
      positions[offset + 1] = targetY;
      positions[offset + 2] = Math.sin(theta) * radius;

      const unitY = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - unitY * unitY));
      const distance = 13 + Math.random() * 21;
      scatterPositions[offset] = Math.cos(angle) * radial * distance;
      scatterPositions[offset + 1] = unitY * distance * 0.7;
      scatterPositions[offset + 2] = Math.sin(angle) * radial * distance;

      const color = palette[FAIRY_COLOR_PATTERN[i % FAIRY_COLOR_PATTERN.length]];
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
      motions[offset] = Math.random();
      motions[offset + 1] = 0.25 + Math.random() * 0.75;
      motions[offset + 2] = i % 37 === 0 ? 4.1 : 2.15 + Math.random() * 1.35;
    }
    return { positions, scatterPositions, colors, motions };
  }, [count, palette]);

  useFrame((rootState, delta) => {
    const material = materialRef.current;
    if (!material) return;
    const target = state === 'FORMED' ? 1 : 0;
    progressRef.current = MathUtils.damp(progressRef.current, target, state === 'FORMED' ? 2.0 : 2.4, delta);
    material.uTime = rootState.clock.elapsedTime;
    material.uProgress = progressRef.current;
    material.uOrbit = 1;
    if (pointsRef.current) pointsRef.current.visible = progressRef.current > 0.004;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aScatter" args={[scatterPositions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
        <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
      </bufferGeometry>
      <glowParticleMaterial
        ref={materialRef}
        uOrbit={1}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
};

const GOLD_MAGIC_COLORS = ['#FFD68A', '#F6C565', '#FFE9B8', '#FFF6DF', '#C7E3FF'] as const;
const GOLD_MAGIC_PATTERN = [0, 1, 2, 0, 3, 1, 0, 2, 3, 0, 4, 1] as const;

export const GoldenMagicParticles = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<GlowParticleShader>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const progressRef = useRef(0);
  const width = useThree(current => current.size.width);
  const count = width < 700 ? 290 : 560;
  const palette = useMemo(() => GOLD_MAGIC_COLORS.map(color => new THREE.Color(color)), []);

  const { positions, scatterPositions, colors, motions } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const motions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      const normalizedY = Math.pow(Math.random(), 0.86);
      const y = -TREE_HEIGHT / 2 + 0.45 + normalizedY * (TREE_HEIGHT - 0.7);
      const coneRadius = TREE_RADIUS * (1 - normalizedY);
      const haloOffset = i % 5 === 0 ? 4.0 + Math.random() * 4.8 : 1.15 + Math.random() * 2.25;
      const radius = coneRadius + haloOffset;
      const theta = Math.random() * Math.PI * 2;
      positions[offset] = Math.cos(theta) * radius;
      positions[offset + 1] = y;
      positions[offset + 2] = Math.sin(theta) * radius;

      const unitY = Math.random() * 2 - 1;
      const shellAngle = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - unitY * unitY));
      const distance = 15 + Math.random() * 22;
      scatterPositions[offset] = Math.cos(shellAngle) * radial * distance;
      scatterPositions[offset + 1] = unitY * distance * 0.75;
      scatterPositions[offset + 2] = Math.sin(shellAngle) * radial * distance;

      const color = palette[GOLD_MAGIC_PATTERN[i % GOLD_MAGIC_PATTERN.length]];
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
      motions[offset] = Math.random();
      motions[offset + 1] = 0.15 + Math.random() * 0.65;
      motions[offset + 2] = i % 19 === 0 ? 3.15 : 1.05 + Math.random() * 1.45;
    }
    return { positions, scatterPositions, colors, motions };
  }, [count, palette]);

  useFrame((rootState, delta) => {
    const material = materialRef.current;
    if (!material) return;
    const target = state === 'FORMED' ? 1 : 0;
    progressRef.current = MathUtils.damp(progressRef.current, target, state === 'FORMED' ? 1.35 : 1.9, delta);
    material.uTime = rootState.clock.elapsedTime;
    material.uProgress = progressRef.current;
    material.uOrbit = 1;
    if (pointsRef.current) pointsRef.current.visible = progressRef.current > 0.004;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aScatter" args={[scatterPositions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
        <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
      </bufferGeometry>
      <glowParticleMaterial
        ref={materialRef}
        uOrbit={1}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
};

const createSeededRandom = (seed: number) => {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
};

type DeerParticleBuffers = {
  positions: Float32Array;
  scatterPositions: Float32Array;
  colors: Float32Array;
  motions: Float32Array;
};

const buildDeerParticles = (): DeerParticleBuffers => {
  const random = createSeededRandom(0xDE3A12);
  const palette = LIGHT_PARTICLE_COLORS.map(color => new THREE.Color(color));
  const basePositions: number[] = [];
  const baseColors: number[] = [];
  const baseMotions: number[] = [];

  const addPoint = (x: number, y: number, z: number, colorIndex: number, sizeScale = 1) => {
    const color = palette[colorIndex % palette.length];
    basePositions.push(x, y, z);
    baseColors.push(color.r, color.g, color.b);
    baseMotions.push(random(), random(), sizeScale * (1.05 + random() * 1.55));
  };

  const addEllipse = (
    centerX: number,
    centerY: number,
    radiusX: number,
    radiusY: number,
    count: number,
    colorIndex: number,
    outline = false
  ) => {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const radial = outline ? 0.84 + random() * 0.16 : Math.sqrt(random());
      addPoint(
        centerX + Math.cos(angle) * radiusX * radial,
        centerY + Math.sin(angle) * radiusY * radial,
        (random() - 0.5) * 0.32,
        colorIndex,
        outline ? 1.1 : 0.9
      );
    }
  };

  const addCapsule = (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    radius: number,
    count: number,
    colorIndex: number,
    sizeScale = 1
  ) => {
    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const length = Math.hypot(deltaX, deltaY) || 1;
    const perpX = -deltaY / length;
    const perpY = deltaX / length;
    for (let i = 0; i < count; i++) {
      const along = random();
      const across = (random() * 2 - 1) * radius;
      addPoint(
        startX + deltaX * along + perpX * across,
        startY + deltaY * along + perpY * across,
        (random() - 0.5) * 0.26,
        colorIndex,
        sizeScale
      );
    }
  };

  const addBranch = (points: ReadonlyArray<readonly [number, number]>, radius: number, colorIndex: number) => {
    for (let segment = 0; segment < points.length - 1; segment++) {
      const [startX, startY] = points[segment];
      const [endX, endY] = points[segment + 1];
      const length = Math.hypot(endX - startX, endY - startY);
      addCapsule(startX, startY, endX, endY, radius, Math.max(4, Math.round(length * 54)), colorIndex, 0.88);
    }
  };

  // Body, chest and neck.
  addEllipse(0, 2.7, 3.05, 1.48, 310, 1);
  addEllipse(0, 2.7, 3.05, 1.48, 135, 2, true);
  addCapsule(1.75, 3.15, 3.42, 6.0, 0.72, 150, 0);
  addCapsule(1.95, 3.35, 3.35, 5.95, 0.2, 55, 2);

  // Head, muzzle and ears.
  addEllipse(4.05, 6.55, 1.02, 0.78, 120, 1);
  addEllipse(4.05, 6.55, 1.02, 0.78, 70, 2, true);
  addEllipse(5.0, 6.08, 0.7, 0.42, 55, 0);
  addEllipse(5.0, 6.08, 0.7, 0.42, 28, 2, true);
  addCapsule(3.78, 7.0, 3.48, 7.72, 0.18, 34, 0);
  addCapsule(4.26, 7.02, 4.58, 7.75, 0.18, 34, 1);

  // Four legs with a slight bend so the silhouette reads as a standing deer.
  addCapsule(1.78, 2.25, 1.62, 0.2, 0.23, 62, 0);
  addCapsule(1.62, 0.2, 1.52, -2.05, 0.17, 52, 1);
  addCapsule(2.56, 2.2, 2.82, 0.35, 0.22, 58, 1);
  addCapsule(2.82, 0.35, 2.96, -1.95, 0.16, 48, 0);
  addCapsule(-1.92, 2.18, -2.42, 0.25, 0.25, 64, 1);
  addCapsule(-2.42, 0.25, -2.62, -2.05, 0.18, 52, 0);
  addCapsule(-0.95, 2.25, -0.7, 0.3, 0.23, 58, 0);
  addCapsule(-0.7, 0.3, -0.52, -2.0, 0.17, 50, 1);
  addCapsule(1.5, -2.12, 1.92, -2.16, 0.16, 20, 2);
  addCapsule(2.93, -2.02, 3.36, -2.04, 0.16, 20, 2);
  addCapsule(-2.68, -2.12, -2.22, -2.1, 0.18, 22, 2);
  addCapsule(-0.6, -2.08, -0.18, -2.04, 0.17, 20, 2);

  // Tail and bright facial accents.
  addCapsule(-2.93, 3.38, -3.48, 3.78, 0.25, 54, 2);
  for (let i = 0; i < 10; i++) addPoint(4.57 + (random() - 0.5) * 0.12, 6.72 + (random() - 0.5) * 0.1, 0.36, 2, 2.2);
  for (let i = 0; i < 12; i++) addPoint(5.55 + (random() - 0.5) * 0.22, 6.0 + (random() - 0.5) * 0.16, 0.34, 2, 1.9);

  // Branching antlers: blue, purple and pink strands make the deer unmistakable.
  addBranch([[3.84, 7.22], [3.52, 7.95], [2.98, 8.55], [2.24, 8.96]], 0.042, 0);
  addBranch([[3.52, 7.95], [3.52, 8.7], [3.2, 9.25]], 0.04, 2);
  addBranch([[2.98, 8.55], [2.25, 8.38], [1.65, 8.56]], 0.039, 1);
  addBranch([[2.7, 8.8], [2.27, 9.35]], 0.039, 0);
  addBranch([[4.25, 7.22], [4.66, 7.95], [5.25, 8.55], [6.04, 8.84]], 0.042, 2);
  addBranch([[4.66, 7.95], [4.86, 8.72], [4.72, 9.3]], 0.04, 0);
  addBranch([[5.25, 8.55], [6.03, 8.38], [6.55, 8.6]], 0.039, 1);
  addBranch([[5.55, 8.78], [5.9, 9.35]], 0.039, 2);

  const count = basePositions.length / 3;
  const positions = new Float32Array(basePositions);
  const scatterPositions = new Float32Array(count * 3);
  const colors = new Float32Array(baseColors);
  const motions = new Float32Array(baseMotions);

  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    const spread = 1.22 + random() * 1.48;
    scatterPositions[offset] = basePositions[offset] * spread + (random() - 0.5) * 3.2;
    scatterPositions[offset + 1] = basePositions[offset + 1] * spread + (random() - 0.5) * 3.2;
    scatterPositions[offset + 2] = basePositions[offset + 2] * spread + (random() - 0.5) * 7;
  }

  return { positions, scatterPositions, colors, motions };
};

const DEER_POSITION: [number, number, number] = [12.25, -7.15, 5.0];

export const ParticleDeer = ({ visible }: { visible: boolean }) => {
  const groupRef = useRef<THREE.Group>(null);
  const materialRef = useRef<GlowParticleShader>(null);
  const progressRef = useRef(0);
  const { positions, scatterPositions, colors, motions } = useMemo(buildDeerParticles, []);

  useFrame((rootState, delta) => {
    const material = materialRef.current;
    const group = groupRef.current;
    if (!material || !group) return;
    progressRef.current = MathUtils.damp(progressRef.current, visible ? 1 : 0, visible ? 2.8 : 2.35, delta);
    material.uTime = rootState.clock.elapsedTime;
    material.uProgress = progressRef.current;
    material.uOrbit = 0;
    group.visible = progressRef.current > 0.004;

    const time = rootState.clock.elapsedTime;
    group.position.y = DEER_POSITION[1] + Math.sin(time * 1.15) * 0.18 * progressRef.current;
    group.rotation.y = -0.08 + Math.sin(time * 0.72) * 0.095 * progressRef.current;
  });

  return (
    <group ref={groupRef} position={DEER_POSITION} scale={0.92} rotation={[0, -0.08, 0]}>
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aScatter" args={[scatterPositions, 3]} />
          <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
          <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
        </bufferGeometry>
        <glowParticleMaterial
          ref={materialRef}
          uOrbit={0}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>
    </group>
  );
};
