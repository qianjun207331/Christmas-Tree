import { useMemo, useRef } from 'react';
import { extend, useFrame, useThree } from '@react-three/fiber';
import type { Object3DNode } from '@react-three/fiber';
import { Billboard, shaderMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { MathUtils } from 'three';
import type { WishPhase } from './wishTypes';

const BackdropMaterial = shaderMaterial(
  { uTime: 0 },
  `varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`,
  `uniform float uTime;
  varying vec3 vDirection;
  void main() {
    vec3 direction = normalize(vDirection);
    vec3 midnight = vec3(0.007, 0.018, 0.064);
    vec3 indigo = vec3(0.027, 0.014, 0.092);
    vec3 abyss = vec3(0.004, 0.008, 0.03);
    vec3 color = mix(abyss, indigo, smoothstep(-0.82, 0.02, direction.y));
    color = mix(color, midnight, smoothstep(-0.02, 0.92, direction.y));

    float bandCoordinate = (direction.y + 0.1) * 2.5;
    float nebulaBand = exp(-bandCoordinate * bandCoordinate);
    float waveOne = 0.5 + 0.5 * sin(direction.x * 4.3 + direction.z * 2.2 + uTime * 0.018);
    float waveTwo = 0.5 + 0.5 * sin(direction.z * 3.5 - direction.x * 1.7 + 1.9);
    float nebula = smoothstep(0.34, 0.96, waveOne * waveTwo * 1.7);
    vec3 violetCloud = mix(vec3(0.035, 0.105, 0.34), vec3(0.15, 0.047, 0.3), waveOne);
    color += violetCloud * nebula * nebulaBand * 0.46;

    float roseSide = max(0.5 + 0.5 * direction.x, 0.0);
    float roseGlow = roseSide * roseSide * roseSide * nebulaBand;
    color += vec3(0.3, 0.078, 0.21) * roseGlow * 0.16;

    float horizonCoordinate = (direction.y + 0.55) * 3.6;
    float horizonHaze = exp(-horizonCoordinate * horizonCoordinate);
    color += vec3(0.026, 0.042, 0.115) * horizonHaze * 0.3;
    gl_FragColor = vec4(color, 1.0);
  }`
);

const SnowMaterial = shaderMaterial(
  { uTime: 0, uOpacity: 1, uPixelRatio: 1 },
  `uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  attribute vec3 aMotion;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float phase = aMotion.x * 6.2831853;
    float speed = 0.72 + aMotion.y * 0.8;
    float fallenY = mod(position.y - uTime * (1.3 + speed * 1.45) + 22.0, 50.0) - 22.0;
    float sway = sin(uTime * (0.25 + aMotion.y * 0.2) + phase) * 1.45;
    sway += sin(uTime * 0.13 + position.z * 0.12) * 0.55;
    vec3 transformed = vec3(position.x + sway, fallenY, position.z + cos(uTime * 0.21 + phase) * 0.55);
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    float twinkle = 0.78 + 0.22 * sin(uTime * (1.4 + aMotion.y) + phase * 2.0);
    gl_PointSize = (98.0 * aMotion.z * uPixelRatio * twinkle) / max(9.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    float verticalFade = smoothstep(-22.0, -15.0, fallenY) * (1.0 - smoothstep(23.0, 28.0, fallenY));
    vAlpha = uOpacity * verticalFade * (0.55 + 0.38 * twinkle);
    vColor = aColor;
  }`,
  `varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float radius = length(centered);
    if (radius > 0.5) discard;
    float glow = pow(max(0.0, 1.0 - radius * 2.0), 2.1);
    gl_FragColor = vec4(vColor * (0.85 + glow * 0.55), glow * vAlpha);
  }`
);

const BeamMaterial = shaderMaterial(
  { uTime: 0 },
  `varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`,
  `uniform float uTime;
  varying vec2 vUv;
  void main() {
    float depth = 1.0 - vUv.y;
    float centerDistance = abs(vUv.x - 0.5);
    float halfWidth = mix(0.028, 0.37, pow(depth, 0.86));
    float cone = 1.0 - smoothstep(halfWidth * 0.28, halfWidth, centerDistance);
    float vertical = smoothstep(0.0, 0.055, depth) * (1.0 - smoothstep(0.7, 1.0, depth));
    float breath = 0.78 + 0.22 * sin(uTime * 0.42 + depth * 5.5);
    vec3 beamColor = mix(vec3(0.43, 0.36, 0.92), vec3(0.96, 0.74, 0.47), smoothstep(0.0, 0.5, depth));
    float alpha = cone * vertical * breath * 0.095;
    gl_FragColor = vec4(beamColor * (0.8 + breath * 0.35), alpha);
  }`
);

const WishBurstMaterial = shaderMaterial(
  { uTime: 0, uProgress: 0, uActive: 0 },
  `uniform float uTime;
  uniform float uProgress;
  uniform float uActive;
  attribute vec3 aColor;
  attribute vec3 aMotion;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float progress = clamp(uProgress, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);
    float radius = eased * (3.0 + aMotion.x * 18.0);
    vec3 transformed = position * radius;
    transformed.y += (aMotion.y - 0.35) * eased * 4.2 - eased * eased * 2.1;
    transformed.x += sin(uTime * 1.25 + aMotion.z * 6.2831853 + radius * 0.35) * 0.4 * eased;
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    float shimmer = 0.66 + 0.34 * sin(uTime * 3.4 + aMotion.z * 13.0);
    gl_PointSize = (210.0 * aMotion.z * shimmer) / max(8.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    vColor = aColor;
    vAlpha = uActive * smoothstep(0.0, 0.07, progress) * (1.0 - smoothstep(0.4, 1.0, progress));
  }`,
  `varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float radius = length(centered);
    if (radius > 0.5) discard;
    float core = pow(max(0.0, 1.0 - radius * 2.0), 2.4);
    float halo = pow(max(0.0, 1.0 - radius * 1.65), 1.4) * 0.55;
    gl_FragColor = vec4(vColor * (0.9 + core * 1.9), clamp((core + halo) * vAlpha, 0.0, 1.0));
  }`
);

extend({ BackdropMaterial, SnowMaterial, BeamMaterial, WishBurstMaterial });

type BackdropShader = InstanceType<typeof BackdropMaterial> & { uTime: number };
type SnowShader = InstanceType<typeof SnowMaterial> & { uTime: number; uOpacity: number; uPixelRatio: number };
type BeamShader = InstanceType<typeof BeamMaterial> & { uTime: number };
type WishBurstShader = InstanceType<typeof WishBurstMaterial> & { uTime: number; uProgress: number; uActive: number };

declare module '@react-three/fiber' {
  interface ThreeElements {
    backdropMaterial: Object3DNode<BackdropShader, typeof BackdropMaterial>;
    snowMaterial: Object3DNode<SnowShader, typeof SnowMaterial>;
    beamMaterial: Object3DNode<BeamShader, typeof BeamMaterial>;
    wishBurstMaterial: Object3DNode<WishBurstShader, typeof WishBurstMaterial>;
  }
}

const makeCloudTexture = (center: string, middle: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  const gradient = context.createRadialGradient(128, 128, 4, 128, 128, 126);
  gradient.addColorStop(0, center);
  gradient.addColorStop(0.38, middle);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export const WonderlandBackdrop = () => {
  const materialRef = useRef<BackdropShader>(null);
  const violetCloud = useMemo(
    () => makeCloudTexture('rgba(136, 108, 255, 0.88)', 'rgba(55, 34, 148, 0.42)'),
    []
  );
  const roseCloud = useMemo(
    () => makeCloudTexture('rgba(255, 110, 190, 0.64)', 'rgba(86, 38, 138, 0.28)'),
    []
  );
  const iceCloud = useMemo(
    () => makeCloudTexture('rgba(90, 175, 255, 0.62)', 'rgba(30, 75, 155, 0.26)'),
    []
  );

  useFrame(state => {
    if (materialRef.current) materialRef.current.uTime = state.clock.elapsedTime;
  });

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[180, 40, 24]} />
        <backdropMaterial ref={materialRef} side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      <sprite position={[-38, 20, -88]} scale={[82, 50, 1]} renderOrder={-8}>
        <spriteMaterial map={violetCloud} transparent opacity={0.38} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      <sprite position={[38, 10, -94]} scale={[66, 44, 1]} renderOrder={-8}>
        <spriteMaterial map={roseCloud} transparent opacity={0.26} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      <sprite position={[16, -18, -86]} scale={[76, 42, 1]} renderOrder={-8}>
        <spriteMaterial map={iceCloud} transparent opacity={0.24} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
    </>
  );
};

const SNOW_COLORS = ['#F5F9FF', '#DCEBFF', '#EEF5FF'] as const;

export const Snowfall = () => {
  const materialRef = useRef<SnowShader>(null);
  const width = useThree(state => state.size.width);
  const pixelRatio = useThree(state => state.viewport.dpr);
  const count = width < 700 ? 430 : 920;
  const colors = useMemo(() => SNOW_COLORS.map(color => new THREE.Color(color)), []);

  const { positions, motions, colorAttributes } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const motions = new Float32Array(count * 3);
    const colorAttributes = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      positions[offset] = (Math.random() - 0.5) * 86;
      positions[offset + 1] = -22 + Math.random() * 50;
      positions[offset + 2] = -28 + Math.random() * 55;
      motions[offset] = Math.random();
      motions[offset + 1] = Math.random();
      motions[offset + 2] = 0.62 + Math.random() * 1.08;
      const color = colors[i % colors.length];
      colorAttributes[offset] = color.r;
      colorAttributes[offset + 1] = color.g;
      colorAttributes[offset + 2] = color.b;
    }
    return { positions, motions, colorAttributes };
  }, [colors, count]);

  useFrame((state, delta) => {
    if (!materialRef.current) return;
    materialRef.current.uTime = state.clock.elapsedTime;
    materialRef.current.uPixelRatio = pixelRatio;
    materialRef.current.uOpacity = MathUtils.damp(materialRef.current.uOpacity, 1, 1.5, delta);
  });

  return (
    <points frustumCulled={false} renderOrder={5}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colorAttributes, 3]} />
      </bufferGeometry>
      <snowMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
    </points>
  );
};

export const VolumetricBeam = () => {
  const materialRef = useRef<BeamShader>(null);
  useFrame(state => {
    if (materialRef.current) materialRef.current.uTime = state.clock.elapsedTime;
  });
  return (
    <Billboard position={[0, -2.0, 0]}>
      <mesh renderOrder={-1}>
        <planeGeometry args={[28, 36]} />
        <beamMaterial ref={materialRef} transparent depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </mesh>
    </Billboard>
  );
};

const makeFloorTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  const gradient = context.createRadialGradient(128, 128, 2, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(84, 62, 178, 0.95)');
  gradient.addColorStop(0.34, 'rgba(44, 31, 112, 0.72)');
  gradient.addColorStop(0.72, 'rgba(19, 15, 62, 0.34)');
  gradient.addColorStop(1, 'rgba(4, 6, 24, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export const WonderlandFloor = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);
  const floorTexture = useMemo(makeFloorTexture, []);
  useFrame((_, delta) => {
    if (!materialRef.current) return;
    const target = state === 'FORMED' ? 0.62 : 0.05;
    materialRef.current.opacity = MathUtils.damp(materialRef.current.opacity, target, 1.5, delta);
  });
  return (
    <mesh position={[0, -11.26, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[20, 72]} />
      <meshStandardMaterial
        ref={materialRef}
        map={floorTexture}
        transparent
        opacity={0.05}
        depthWrite={false}
        roughness={0.32}
        metalness={0.58}
        emissive="#251552"
        emissiveIntensity={0.28}
      />
    </mesh>
  );
};

const BURST_COLORS = ['#FFD68A', '#FFE9B8', '#FFF7DF', '#F4BC61', '#BFDDFF'] as const;

export const WishBurst = ({ phase }: { phase: WishPhase }) => {
  const materialRef = useRef<WishBurstShader>(null);
  const progressRef = useRef(0);
  const activeRef = useRef(0);
  const lastPhaseRef = useRef<WishPhase>('idle');
  const width = useThree(state => state.size.width);
  const count = width < 700 ? 540 : 940;
  const colors = useMemo(() => BURST_COLORS.map(color => new THREE.Color(color)), []);

  const { positions, colors: colorAttributes, motions } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colorAttributes = new Float32Array(count * 3);
    const motions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      const y = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      positions[offset] = Math.cos(angle) * radial;
      positions[offset + 1] = y;
      positions[offset + 2] = Math.sin(angle) * radial;
      const color = colors[i % colors.length];
      colorAttributes[offset] = color.r;
      colorAttributes[offset + 1] = color.g;
      colorAttributes[offset + 2] = color.b;
      motions[offset] = 0.35 + Math.random() * 0.65;
      motions[offset + 1] = Math.random();
      motions[offset + 2] = 1.15 + Math.random() * 2.2;
    }
    return { positions, colors: colorAttributes, motions };
  }, [colors, count]);

  useFrame((state, delta) => {
    const material = materialRef.current;
    if (!material) return;
    if (phase === 'bloom' && lastPhaseRef.current !== 'bloom') progressRef.current = 0;
    lastPhaseRef.current = phase;
    if (phase === 'bloom' || phase === 'message' || phase === 'relighting') {
      progressRef.current = Math.min(1, progressRef.current + delta / 3.7);
    }
    const activeTarget = phase === 'bloom' || phase === 'message' ? 1 : 0;
    activeRef.current = MathUtils.damp(activeRef.current, activeTarget, phase === 'relighting' ? 2.4 : 4.2, delta);
    material.uTime = state.clock.elapsedTime;
    material.uProgress = progressRef.current;
    material.uActive = activeRef.current;
  });

  return (
    <points position={[0, 10.4, 1]} frustumCulled={false} renderOrder={3}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colorAttributes, 3]} />
        <bufferAttribute attach="attributes-aMotion" args={[motions, 3]} />
      </bufferGeometry>
      <wishBurstMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
    </points>
  );
};
