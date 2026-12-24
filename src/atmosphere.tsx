import { useMemo, useRef } from 'react';
import { extend, useFrame, useThree } from '@react-three/fiber';
import type { Object3DNode } from '@react-three/fiber';
import { Billboard, Sparkles, shaderMaterial } from '@react-three/drei';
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
    vec3 midnight = vec3(0.0045, 0.017, 0.066);
    vec3 glacier = vec3(0.009, 0.058, 0.125);
    vec3 lavender = vec3(0.028, 0.028, 0.112);
    vec3 abyss = vec3(0.005, 0.013, 0.038);
    vec3 color = mix(abyss, lavender, smoothstep(-0.88, -0.06, direction.y));
    color = mix(color, midnight, smoothstep(-0.22, 0.52, direction.y));
    float icyHorizon = smoothstep(-0.76, 0.12, direction.y) * (1.0 - smoothstep(0.25, 0.78, direction.y));
    color = mix(color, glacier, icyHorizon * 0.42);

    float bandCoordinate = (direction.y + 0.1) * 2.5;
    float nebulaBand = exp(-bandCoordinate * bandCoordinate);
    float waveOne = 0.5 + 0.5 * sin(direction.x * 4.1 + direction.z * 2.1 + uTime * 0.018);
    float waveTwo = 0.5 + 0.5 * sin(direction.z * 3.4 - direction.x * 1.65 + 1.9);
    float nebula = smoothstep(0.34, 0.96, waveOne * waveTwo * 1.7);
    vec3 iceCloud = mix(vec3(0.022, 0.085, 0.215), vec3(0.058, 0.052, 0.22), waveOne);
    color += iceCloud * nebula * nebulaBand * 0.32;

    float violetSide = max(0.5 + 0.5 * direction.x, 0.0);
    float violetGlow = violetSide * violetSide * violetSide * nebulaBand;
    color += vec3(0.055, 0.058, 0.19) * violetGlow * 0.16;

    float horizonCoordinate = (direction.y + 0.55) * 3.6;
    float horizonHaze = exp(-horizonCoordinate * horizonCoordinate);
    color += vec3(0.015, 0.044, 0.1) * horizonHaze * 0.24;
    gl_FragColor = vec4(color, 1.0);
  }`
);

const AURORA_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPhase;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    float x = uv.x * 3.14159265;
    float waveOne = sin(x * 2.15 + uTime * 0.15 + uPhase);
    float waveTwo = sin(x * 4.7 - uTime * 0.1 + uv.y * 5.6 + uPhase * 1.7);
    float bandCenter = 0.54 + waveOne * 0.085 + waveTwo * 0.03;
    float bandWidth = 0.17 + 0.04 * sin(x * 3.1 + uTime * 0.12 + uPhase * 0.6);
    float normalized = (uv.y - bandCenter) / bandWidth;
    float core = exp(-normalized * normalized * 1.9);
    float veil = exp(-normalized * normalized * 0.42) * 0.4;
    float ribbon = core + veil;
    float curtain = 0.62 + 0.38 * sin(uv.x * 36.0 + sin(uv.y * 11.0 + uTime * 0.36 + uPhase) * 2.4 + uTime * 0.26);
    float taper = smoothstep(0.0, 0.16, uv.x) * (1.0 - smoothstep(0.84, 1.0, uv.x));
    float verticalFade = smoothstep(0.02, 0.14, uv.y) * (1.0 - smoothstep(0.76, 0.98, uv.y));
    float alpha = ribbon * curtain * taper * verticalFade * uOpacity;
    float colorMix = smoothstep(-0.28, 0.28, uv.y - bandCenter + waveOne * 0.08);
    vec3 color = mix(uColorA, uColorB, colorMix);
    color += vec3(0.24, 0.34, 0.46) * pow(core, 2.2) * 0.32;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

const SnowMaterial = shaderMaterial(
  { uTime: 0, uOpacity: 1, uPixelRatio: 1 },
  `uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  attribute vec3 aMotion;
  attribute vec3 aColor;
  attribute float aLayer;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vLayer;
  varying float vPhase;
  varying float vSpeed;
  void main() {
    float phase = aMotion.x * 6.2831853;
    float speed = aMotion.y;
    float layer = aLayer;
    float fallSpeed = mix(1.05, 4.4, layer) + speed * mix(0.52, 2.0, layer);
    float fallenY = mod(position.y - uTime * fallSpeed + 25.0, 58.0) - 25.0;
    float windScale = mix(0.58, 2.4, layer) + speed * 0.34;
    float sway = sin(uTime * (0.22 + speed * 0.2) + phase) * windScale;
    sway += sin(uTime * (0.085 + layer * 0.045) + position.z * 0.11 + phase * 0.7) * windScale * 0.55;
    float swirl = cos(uTime * (0.16 + speed * 0.14) + phase) * windScale * 0.42;
    vec3 transformed = vec3(position.x + sway, fallenY, position.z + swirl);
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    float twinkle = 0.82 + 0.18 * sin(uTime * (1.1 + speed * 1.8) + phase * 3.0);
    gl_PointSize = (92.0 * aMotion.z * uPixelRatio * twinkle) / max(6.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    float verticalFade = smoothstep(-25.0, -20.0, fallenY) * (1.0 - smoothstep(27.0, 33.0, fallenY));
    float nearPulse = layer > 1.5
      ? 0.46 + 0.54 * smoothstep(-0.22, 0.68, sin(uTime * (0.19 + speed * 0.15) + phase * 1.9))
      : 1.0;
    vAlpha = uOpacity * verticalFade * nearPulse * mix(0.5, 0.82, layer) * (0.58 + 0.42 * twinkle);
    vColor = aColor;
    vLayer = layer;
    vPhase = phase;
    vSpeed = speed;
  }`,
  `uniform float uTime;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vLayer;
  varying float vPhase;
  varying float vSpeed;
  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float radius = length(centered);
    if (radius > 0.5) discard;
    if (vLayer < 0.5) {
      float glow = pow(max(0.0, 1.0 - radius * 2.0), 2.35);
      gl_FragColor = vec4(vColor * (0.82 + glow * 0.45), glow * vAlpha);
    } else if (vLayer < 1.5) {
      float angle = uTime * (0.34 + vSpeed * 0.5) + vPhase;
      float c = cos(angle);
      float s = sin(angle);
      vec2 rotated = mat2(c, -s, s, c) * centered;
      float rotatedRadius = length(rotated);
      if (rotatedRadius > 0.5) discard;
      float armA = 1.0 - smoothstep(0.012, 0.038, abs(rotated.y));
      float armB = 1.0 - smoothstep(0.012, 0.038, abs(rotated.x * 0.5 + rotated.y * 0.866));
      float armC = 1.0 - smoothstep(0.012, 0.038, abs(rotated.x * 0.5 - rotated.y * 0.866));
      float arms = max(armA, max(armB, armC)) * (1.0 - smoothstep(0.08, 0.28, rotatedRadius));
      float core = pow(max(0.0, 1.0 - rotatedRadius * 2.55), 2.1);
      float alpha = clamp((core + arms * 0.58) * vAlpha, 0.0, 1.0);
      gl_FragColor = vec4(vColor * (0.86 + core * 0.52), alpha);
    } else {
      float blur = pow(max(0.0, 1.0 - radius * 2.0), 2.7);
      float halo = pow(max(0.0, 1.0 - radius * 1.42), 1.35) * 0.42;
      gl_FragColor = vec4(vColor * (0.84 + blur * 0.44), clamp((blur + halo) * vAlpha, 0.0, 1.0));
    }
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
    vec3 beamColor = mix(vec3(0.36, 0.66, 1.0), vec3(0.76, 0.88, 1.0), smoothstep(0.0, 0.55, depth));
    float alpha = cone * vertical * breath * 0.078;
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

const AURORA_DEFINITIONS: Array<{
  position: [number, number, number];
  size: [number, number];
  rotation: number;
  phase: number;
  opacity: number;
  colorA: string;
  colorB: string;
}> = [
  { position: [-27, 31, -86], size: [88, 25], rotation: -0.08, phase: 0.2, opacity: 0.32, colorA: '#72B9FF', colorB: '#8D8DFF' },
  { position: [5, 23, -81], size: [102, 29], rotation: -0.04, phase: 2.4, opacity: 0.5, colorA: '#62CFFF', colorB: '#9891FF' },
  { position: [28, 20, -86], size: [94, 28], rotation: 0.1, phase: 4.5, opacity: 0.43, colorA: '#6AD8FF', colorB: '#A08DFF' },
];

export const WonderlandBackdrop = () => {
  const materialRef = useRef<BackdropShader>(null);
  const violetCloud = useMemo(
    () => makeCloudTexture('rgba(104, 164, 255, 0.78)', 'rgba(34, 70, 165, 0.34)'),
    []
  );
  const roseCloud = useMemo(
    () => makeCloudTexture('rgba(145, 132, 255, 0.62)', 'rgba(54, 43, 135, 0.24)'),
    []
  );
  const iceCloud = useMemo(
    () => makeCloudTexture('rgba(92, 205, 255, 0.66)', 'rgba(24, 86, 160, 0.26)'),
    []
  );
  const auroraMaterials = useMemo(() => AURORA_DEFINITIONS.map(definition => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: definition.opacity },
      uPhase: { value: definition.phase },
      uColorA: { value: new THREE.Color(definition.colorA) },
      uColorB: { value: new THREE.Color(definition.colorB) },
    },
    vertexShader: AURORA_VERTEX,
    fragmentShader: AURORA_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  })), []);

  useFrame(state => {
    const time = state.clock.elapsedTime;
    if (materialRef.current) materialRef.current.uTime = time;
    auroraMaterials.forEach((material, index) => {
      material.uniforms.uTime.value = time;
      const baseOpacity = [0.32, 0.5, 0.43][index];
      material.uniforms.uOpacity.value = baseOpacity * (0.84 + 0.16 * Math.sin(time * (0.16 + index * 0.035) + index * 1.7));
    });
  });

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[180, 40, 24]} />
        <backdropMaterial ref={materialRef} side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      <sprite position={[-38, 20, -88]} scale={[82, 50, 1]} renderOrder={-8}>
        <spriteMaterial map={violetCloud} transparent opacity={0.18} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      <sprite position={[38, 10, -94]} scale={[66, 44, 1]} renderOrder={-8}>
        <spriteMaterial map={roseCloud} transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      <sprite position={[16, -18, -86]} scale={[76, 42, 1]} renderOrder={-8}>
        <spriteMaterial map={iceCloud} transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      {AURORA_DEFINITIONS.map((definition, index) => (
        <Billboard key={index} position={definition.position}>
          <mesh rotation={[0, 0, definition.rotation]} material={auroraMaterials[index]} renderOrder={-7}>
            <planeGeometry args={definition.size} />
          </mesh>
        </Billboard>
      ))}
    </>
  );
};

const SNOW_COLORS = ['#D9F1FF', '#F2FAFF', '#A9D8FF', '#C7E8FF'] as const;

export const Snowfall = () => {
  const materialRef = useRef<SnowShader>(null);
  const width = useThree(state => state.size.width);
  const pixelRatio = useThree(state => state.viewport.dpr);
  const compact = width < 700;
  const count = compact ? 574 : 1242;
  const colors = useMemo(() => SNOW_COLORS.map(color => new THREE.Color(color)), []);

  const { positions, motions, colorAttributes, layers } = useMemo(() => {
    const layerCounts = compact ? [390, 174, 10] : [820, 400, 22];
    const positions = new Float32Array(count * 3);
    const motions = new Float32Array(count * 3);
    const colorAttributes = new Float32Array(count * 3);
    const layers = new Float32Array(count);
    let index = 0;
    layerCounts.forEach((layerTotal, layer) => {
      for (let local = 0; local < layerTotal; local++, index++) {
        const offset = index * 3;
        const spreadX = layer === 2 ? 64 : 90;
        positions[offset] = (Math.random() - 0.5) * spreadX;
        positions[offset + 1] = -25 + Math.random() * 58;
        positions[offset + 2] = layer === 0
          ? -32 + Math.random() * 24
          : layer === 1
            ? -10 + Math.random() * 34
            : 32 + Math.random() * 18;
        motions[offset] = Math.random();
        motions[offset + 1] = Math.random();
        motions[offset + 2] = layer === 0
          ? 1.0 + Math.random() * 0.65
          : layer === 1
            ? 2.05 + Math.random() * 0.9
            : 2.1 + Math.random() * 1.45;
        layers[index] = layer;
        const paletteOffset = layer === 0 ? 2 : layer === 1 ? 0 : 1;
        const color = colors[(index + paletteOffset) % colors.length];
        colorAttributes[offset] = color.r;
        colorAttributes[offset + 1] = color.g;
        colorAttributes[offset + 2] = color.b;
      }
    });
    return { positions, motions, colorAttributes, layers };
  }, [colors, compact, count]);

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
        <bufferAttribute attach="attributes-aLayer" args={[layers, 1]} />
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
  gradient.addColorStop(0, 'rgba(238, 250, 255, 0.97)');
  gradient.addColorStop(0.2, 'rgba(187, 232, 255, 0.84)');
  gradient.addColorStop(0.48, 'rgba(100, 177, 233, 0.5)');
  gradient.addColorStop(0.76, 'rgba(27, 72, 135, 0.22)');
  gradient.addColorStop(1, 'rgba(3, 10, 28, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  let seed = 0x51A0F7;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  context.globalCompositeOperation = 'lighter';
  for (let drift = 0; drift < 34; drift++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 104;
    const x = 128 + Math.cos(angle) * radius;
    const y = 128 + Math.sin(angle) * radius;
    const sizeX = 7 + random() * 19;
    const sizeY = 3 + random() * 9;
    const snowPatch = context.createRadialGradient(x, y, 0, x, y, sizeX);
    snowPatch.addColorStop(0, `rgba(230, 247, 255, ${0.12 + random() * 0.14})`);
    snowPatch.addColorStop(0.55, 'rgba(166, 222, 255, 0.08)');
    snowPatch.addColorStop(1, 'rgba(100, 180, 255, 0)');
    context.save();
    context.translate(x, y);
    context.rotate(random() * Math.PI);
    context.scale(1, sizeY / sizeX);
    context.fillStyle = snowPatch;
    context.beginPath();
    context.arc(0, 0, sizeX, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  context.globalCompositeOperation = 'source-over';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export const WonderlandFloor = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);
  const floorTexture = useMemo(makeFloorTexture, []);
  const compact = useThree(current => current.size.width < 700);
  useFrame((_, delta) => {
    if (!materialRef.current) return;
    const target = state === 'FORMED' ? 0.7 : 0.05;
    materialRef.current.opacity = MathUtils.damp(materialRef.current.opacity, target, 1.5, delta);
  });
  return (
    <>
      <mesh position={[0, -11.26, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[20, 72]} />
        <meshStandardMaterial
          ref={materialRef}
          map={floorTexture}
          color="#F2FAFF"
          transparent
          opacity={0.05}
          depthWrite={false}
          roughness={0.82}
          metalness={0.1}
          emissive="#77BFF2"
          emissiveIntensity={0.28}
        />
      </mesh>
      <Sparkles
        count={compact ? 48 : 100}
        scale={[30, 1.25, 30]}
        position={[0, -11.02, 0]}
        size={compact ? 2.0 : 2.8}
        speed={0.1}
        opacity={0.65}
        color="#D8F2FF"
        noise={0.8}
      />
    </>
  );
};

const BURST_COLORS = ['#BDE9FF', '#8FD8FF', '#F0FAFF', '#A7B8FF', '#D8E9FF'] as const;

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
