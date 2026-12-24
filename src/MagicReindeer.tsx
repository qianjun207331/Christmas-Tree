import { useEffect, useMemo, useRef } from 'react';
import { extend, useFrame, useThree } from '@react-three/fiber';
import type { Object3DNode } from '@react-three/fiber';
import { shaderMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { MathUtils } from 'three';

type Vec3Tuple = readonly [number, number, number];

const HEAD_POSITION: Vec3Tuple = [1.58, 3.72, 0];
const GROUND_Y = -9.7;
const DESKTOP_LATERAL_CENTER = 12.8;
const MOBILE_LATERAL_CENTER = 11.4;
const DESKTOP_LATERAL_AMPLITUDE = 1.6;
const MOBILE_LATERAL_AMPLITUDE = 1.0;
const DESKTOP_DEPTH_CENTER = 5.2;
const MOBILE_DEPTH_CENTER = 4.0;
const DESKTOP_DEPTH_AMPLITUDE = 0.9;
const MOBILE_DEPTH_AMPLITUDE = 0.55;

const ANTLER_BASE: ReadonlyArray<{ points: ReadonlyArray<Vec3Tuple>; radius: number }> = [
  {
    points: [[0.02, 0.26, 0.19], [-0.32, 0.78, 0.42], [-0.72, 1.28, 0.56], [-1.08, 1.78, 0.66], [-1.12, 2.28, 0.72]],
    radius: 0.052,
  },
  {
    points: [[-0.3, 0.75, 0.42], [-0.78, 0.82, 0.63], [-1.12, 1.08, 0.78]],
    radius: 0.038,
  },
  {
    points: [[-0.58, 1.1, 0.52], [-1.12, 1.22, 0.72], [-1.5, 1.52, 0.85]],
    radius: 0.036,
  },
  {
    points: [[-0.84, 1.48, 0.6], [-1.42, 1.68, 0.78], [-1.78, 2.02, 0.88]],
    radius: 0.034,
  },
  {
    points: [[-1.04, 1.9, 0.67], [-0.58, 2.34, 0.8], [-0.34, 2.72, 0.84]],
    radius: 0.032,
  },
];

const LEG_DEFINITIONS = [
  { name: 'LegFrontNear', shinName: 'ShinFrontNear', position: [0.78, 1.86, 0.36] as Vec3Tuple },
  { name: 'LegFrontFar', shinName: 'ShinFrontFar', position: [0.78, 1.86, -0.36] as Vec3Tuple },
  { name: 'LegHindNear', shinName: 'ShinHindNear', position: [-0.84, 1.86, 0.4] as Vec3Tuple },
  { name: 'LegHindFar', shinName: 'ShinHindFar', position: [-0.84, 1.86, -0.4] as Vec3Tuple },
] as const;

const ReindeerVeilMaterial = shaderMaterial(
  {
    uTime: 0,
    uProgress: 0,
    uDeerAngle: 0,
    uPixelRatio: 1,
    uDeerPos: new THREE.Vector3(),
  },
  `uniform float uTime;
  uniform float uProgress;
  uniform float uDeerAngle;
  uniform float uPixelRatio;
  uniform vec3 uDeerPos;
  attribute vec3 aScatter;
  attribute vec3 aColor;
  attribute vec3 aMotion;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float progress = clamp(uProgress, 0.0, 1.0);
    float eased = progress * progress * (3.0 - 2.0 * progress);
    float phase = aMotion.x * 6.2831853;
    float speed = aMotion.y;

    vec3 local = position;
    local.x += sin(uTime * (0.72 + speed) + phase) * 0.075;
    local.y += cos(uTime * (0.58 + speed) + phase * 1.35) * 0.085;
    local.z += sin(uTime * (0.82 + speed) + phase * 0.7) * 0.07;
    float c = cos(uDeerAngle);
    float s = sin(uDeerAngle);
    vec3 rotated = vec3(local.x * c + local.z * s, local.y, -local.x * s + local.z * c);
    vec3 targetPosition = uDeerPos + rotated;

    float scatterAngle = uTime * (0.08 + speed * 0.1) + aMotion.x * 0.45 + (1.0 - eased) * 2.4;
    float cs = cos(scatterAngle);
    float ss = sin(scatterAngle);
    vec3 scattered = vec3(
      aScatter.x * cs - aScatter.z * ss,
      aScatter.y + sin(uTime * 0.48 + phase) * 1.15,
      aScatter.x * ss + aScatter.z * cs
    );

    vec3 transformed = mix(scattered, targetPosition, eased);
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + speed * 3.0) + phase * 5.0);
    float convergence = sin(3.14159265 * min(1.0, progress / 0.85));
    gl_PointSize = (154.0 * aMotion.z * (0.56 + 0.58 * convergence) * (0.72 + 0.28 * twinkle) * uPixelRatio) / max(8.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    vColor = aColor;
    float fade = smoothstep(0.02, 0.4, progress) * (0.62 + 0.38 * progress);
    vAlpha = fade * (0.3 + 0.7 * convergence) * (0.56 + 0.44 * twinkle);
  }`,
  `varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float radius = length(centered);
    if (radius > 0.5) discard;
    float core = pow(max(0.0, 1.0 - radius * 2.0), 2.35);
    float halo = pow(max(0.0, 1.0 - radius * 1.65), 1.35) * 0.55;
    gl_FragColor = vec4(vColor * (0.86 + core * 1.85), clamp((core + halo) * vAlpha, 0.0, 1.0));
  }`
);

const ReindeerTrailMaterial = shaderMaterial(
  { uPixelRatio: 1 },
  `uniform float uPixelRatio;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (156.0 * aSize * uPixelRatio) / max(8.0, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    vColor = aColor;
    vAlpha = aAlpha;
  }`,
  `varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float radius = length(centered);
    if (radius > 0.5) discard;
    float core = pow(max(0.0, 1.0 - radius * 2.0), 2.6);
    float halo = pow(max(0.0, 1.0 - radius * 1.62), 1.35) * 0.58;
    gl_FragColor = vec4(vColor * (0.9 + core * 1.9), clamp((core + halo) * vAlpha, 0.0, 1.0));
  }`
);

extend({ ReindeerVeilMaterial, ReindeerTrailMaterial });

type VeilShader = InstanceType<typeof ReindeerVeilMaterial> & {
  uTime: number;
  uProgress: number;
  uDeerAngle: number;
  uPixelRatio: number;
  uDeerPos: THREE.Vector3;
};
type TrailShader = InstanceType<typeof ReindeerTrailMaterial> & { uPixelRatio: number };

declare module '@react-three/fiber' {
  interface ThreeElements {
    reindeerVeilMaterial: Object3DNode<VeilShader, typeof ReindeerVeilMaterial>;
    reindeerTrailMaterial: Object3DNode<TrailShader, typeof ReindeerTrailMaterial>;
  }
}

const VEIL_COLORS = ['#BDE9FF', '#8FA9FF', '#D5CCFF', '#F2FAFF', '#7ED8FF'] as const;
const VEIL_PATTERN = [0, 1, 2, 0, 3, 1, 4, 2, 0] as const;
const TRAIL_COLORS = ['#BDE9FF', '#F2FAFF', '#94B7FF', '#D8CCFF'] as const;

const buildVeilGeometry = (count: number) => {
  const positions = new Float32Array(count * 3);
  const scatterPositions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const motions = new Float32Array(count * 3);
  const palette = VEIL_COLORS.map(color => new THREE.Color(color));
  const ellipsoids = [
    { center: [0, 2.15, 0], radii: [1.35, 0.88, 0.78] },
    { center: [0.84, 2.3, 0], radii: [0.82, 0.9, 0.72] },
    { center: [-0.9, 2.18, 0], radii: [0.96, 0.88, 0.8] },
    { center: [1.12, 3.02, 0], radii: [0.62, 1.06, 0.56] },
    { center: [1.72, 3.78, 0], radii: [0.72, 0.62, 0.56] },
  ] as const;

  for (let index = 0; index < count; index++) {
    const offset = index * 3;
    const region = Math.random();
    let x = 0;
    let y = 0;
    let z = 0;

    if (region < 0.43) {
      const ellipsoid = ellipsoids[Math.floor(Math.random() * ellipsoids.length)];
      const vertical = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - vertical * vertical));
      const expansion = 1.02 + Math.random() * 0.38;
      x = ellipsoid.center[0] + Math.cos(angle) * radial * ellipsoid.radii[0] * expansion;
      y = ellipsoid.center[1] + vertical * ellipsoid.radii[1] * expansion;
      z = ellipsoid.center[2] + Math.sin(angle) * radial * ellipsoid.radii[2] * expansion;
    } else if (region < 0.72) {
      const branch = ANTLER_BASE[Math.floor(Math.random() * ANTLER_BASE.length)];
      const segment = Math.floor(Math.random() * (branch.points.length - 1));
      const t = Math.random();
      const first = branch.points[segment];
      const second = branch.points[segment + 1];
      const side = Math.random() < 0.5 ? 1 : -1;
      x = HEAD_POSITION[0] + first[0] + (second[0] - first[0]) * t + (Math.random() - 0.5) * 0.24;
      y = HEAD_POSITION[1] + first[1] + (second[1] - first[1]) * t + (Math.random() - 0.5) * 0.24;
      z = (first[2] + (second[2] - first[2]) * t) * side + (Math.random() - 0.5) * 0.24;
    } else if (region < 0.86) {
      const ellipsoid = region < 0.79 ? ellipsoids[3] : ellipsoids[4];
      const vertical = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - vertical * vertical));
      const expansion = 1.05 + Math.random() * 0.42;
      x = ellipsoid.center[0] + Math.cos(angle) * radial * ellipsoid.radii[0] * expansion;
      y = ellipsoid.center[1] + vertical * ellipsoid.radii[1] * expansion;
      z = ellipsoid.center[2] + Math.sin(angle) * radial * ellipsoid.radii[2] * expansion;
    } else {
      const angle = Math.random() * Math.PI * 2;
      const radius = 1.0 + Math.random() * 2.25;
      x = Math.cos(angle) * radius;
      y = 0.06 + Math.random() * 0.62;
      z = Math.sin(angle) * radius;
    }

    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;

    const scatterAngle = Math.random() * Math.PI * 2;
    const scatterRadius = 13.5 + Math.random() * 11.5;
    scatterPositions[offset] = Math.cos(scatterAngle) * scatterRadius;
    scatterPositions[offset + 1] = -8 + Math.random() * 18.5;
    scatterPositions[offset + 2] = Math.sin(scatterAngle) * scatterRadius;

    const color = palette[VEIL_PATTERN[index % VEIL_PATTERN.length]];
    colors[offset] = color.r;
    colors[offset + 1] = color.g;
    colors[offset + 2] = color.b;
    motions[offset] = Math.random();
    motions[offset + 1] = Math.random();
    motions[offset + 2] = 0.72 + Math.random() * 1.18;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatterPositions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMotion', new THREE.BufferAttribute(motions, 3));
  return geometry;
};

const makeAuraTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  const gradient = context.createRadialGradient(128, 128, 2, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(240, 250, 255, 0.72)');
  gradient.addColorStop(0.24, 'rgba(163, 222, 255, 0.52)');
  gradient.addColorStop(0.52, 'rgba(137, 141, 255, 0.25)');
  gradient.addColorStop(1, 'rgba(86, 113, 220, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const buildIdleClip = () => {
  const headTimes = [0, 1.6, 3.2, 4.8, 6.4];
  const tailTimes = [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4];
  const blinkTimes = [0, 2.25, 2.38, 2.5, 2.62, 2.76, 5.05, 5.18, 5.3, 5.42, 5.56, 6.4];
  const blinkValues = [
    1, 1, 1, 1, 1, 1, 1, 0.62, 1, 1, 0.06, 1, 1, 0.62, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1, 0.62, 1, 1, 0.06, 1, 1, 0.62, 1, 1, 1, 1,
  ];
  const antlerValues = [
    0.82, 0.82, 0.82, 1.05, 1.05, 1.05, 1.2, 1.2, 1.2, 0.9, 0.9, 0.9,
    1.16, 1.16, 1.16, 0.98, 0.98, 0.98, 0.84, 0.84, 0.84, 1.12, 1.12, 1.12,
    0.94, 0.94, 0.94, 1.17, 1.17, 1.17, 0.9, 0.9, 0.9, 0.82, 0.82, 0.82,
    1.04, 1.04, 1.04, 0.99, 0.99, 0.99, 0.82, 0.82, 0.82,
  ];
  return new THREE.AnimationClip('idle', 6.4, [
    new THREE.NumberKeyframeTrack('HeadRig.rotation[y]', headTimes, [-0.045, 0.075, 0.015, -0.055, -0.045]),
    new THREE.NumberKeyframeTrack('HeadRig.rotation[z]', headTimes, [0.025, 0.014, 0.036, 0.02, 0.025]),
    new THREE.NumberKeyframeTrack('HeadRig.rotation[x]', headTimes, [0, 0.016, -0.012, 0.01, 0]),
    new THREE.NumberKeyframeTrack('TailRig.rotation[z]', tailTimes, [-0.18, 0.12, -0.1, 0.18, -0.12, 0.1, -0.18]),
    new THREE.VectorKeyframeTrack('AntlerPulse.scale', [0, 0.45, 0.9, 1.35, 1.8, 2.25, 2.7, 3.15, 3.6, 4.05, 4.5, 4.95, 5.4, 5.85, 6.4], antlerValues),
    new THREE.VectorKeyframeTrack('BodyBreath.scale', headTimes, [
      1, 1, 1, 1.012, 1.026, 1.018, 1, 1.004, 0.996, 1.012, 1.022, 1.015, 1, 1, 1,
    ]),
    new THREE.VectorKeyframeTrack('EyeLeft.scale', blinkTimes, blinkValues),
    new THREE.VectorKeyframeTrack('EyeRight.scale', blinkTimes, blinkValues),
  ]);
};

const buildWalkClip = () => {
  const times = [0, 0.3, 0.6, 0.9, 1.2];
  const pairA = [0.27, 0, -0.27, 0, 0.27];
  const pairB = [-0.27, 0, 0.27, 0, -0.27];
  const shinA = [0.03, -0.07, -0.25, -0.06, 0.03];
  const shinB = [0.03, -0.03, -0.24, -0.08, 0.03];
  return new THREE.AnimationClip('walk', 1.2, [
    new THREE.NumberKeyframeTrack('LegFrontNear.rotation[z]', times, pairA),
    new THREE.NumberKeyframeTrack('ShinFrontNear.rotation[z]', times, shinA),
    new THREE.NumberKeyframeTrack('LegHindFar.rotation[z]', times, pairA),
    new THREE.NumberKeyframeTrack('ShinHindFar.rotation[z]', times, shinA),
    new THREE.NumberKeyframeTrack('LegFrontFar.rotation[z]', times, pairB),
    new THREE.NumberKeyframeTrack('ShinFrontFar.rotation[z]', times, shinB),
    new THREE.NumberKeyframeTrack('LegHindNear.rotation[z]', times, pairB),
    new THREE.NumberKeyframeTrack('ShinHindNear.rotation[z]', times, shinB),
    new THREE.VectorKeyframeTrack('DeerRig.position', times, [
      0, 0, 0, 0, 0.035, 0, 0, 0, 0, 0, 0.035, 0, 0, 0, 0,
    ]),
  ]);
};

export const MagicReindeer = ({ active }: { active: boolean }) => {
  const rootRef = useRef<THREE.Group>(null);
  const rigRef = useRef<THREE.Group>(null);
  const antlerPulseRef = useRef<THREE.Group>(null);
  const haloGroupRef = useRef<THREE.Group>(null);
  const bodyHaloRef = useRef<THREE.Sprite>(null);
  const purpleLightRef = useRef<THREE.PointLight>(null);
  const goldLightRef = useRef<THREE.PointLight>(null);
  const veilMaterialRef = useRef<VeilShader>(null);
  const trailMaterialRef = useRef<TrailShader>(null);
  const progressRef = useRef(0);
  const walkWeightRef = useRef(0);
  const walkTimeRef = useRef(Math.PI);
  const yawRef = useRef(Math.PI);
  const actionsRef = useRef<{
    mixer: THREE.AnimationMixer;
    idle: THREE.AnimationAction;
    walk: THREE.AnimationAction;
  } | null>(null);
  const compact = useThree(current => current.size.width < 700);
  const pixelRatio = useThree(current => current.viewport.dpr);
  const camera = useThree(current => current.camera);
  const veilCount = compact ? 520 : 860;
  const trailCount = compact ? 96 : 156;

  const auraTexture = useMemo(makeAuraTexture, []);
  const veilGeometry = useMemo(() => buildVeilGeometry(veilCount), [veilCount]);

  const geometries = useMemo(() => {
    const sphere = new THREE.SphereGeometry(1, 40, 28);
    const body = new THREE.CapsuleGeometry(0.64, 1.42, 10, 28);
    const neck = new THREE.CapsuleGeometry(0.34, 1.08, 8, 24);
    const upperLeg = new THREE.CapsuleGeometry(0.145, 0.62, 8, 18);
    const lowerLeg = new THREE.CapsuleGeometry(0.082, 0.68, 8, 16);
    const eyes = new THREE.SphereGeometry(0.058, 22, 16);
    const antlers = ANTLER_BASE.flatMap(branch => [1, -1].map(side => {
      const curve = new THREE.CatmullRomCurve3(branch.points.map(([x, y, z]) => new THREE.Vector3(x, y, z * side)));
      return new THREE.TubeGeometry(curve, 28, branch.radius, 7, false);
    }));
    return { sphere, body, neck, upperLeg, lowerLeg, eyes, antlers };
  }, []);

  const materials = useMemo(() => {
    const pearl = new THREE.MeshPhysicalMaterial({
      color: '#E7F1FB',
      roughness: 0.28,
      metalness: 0.1,
      clearcoat: 0.82,
      clearcoatRoughness: 0.18,
      sheen: 0.85,
      sheenColor: new THREE.Color('#CDEBFF'),
      sheenRoughness: 0.36,
      iridescence: 0.5,
      iridescenceIOR: 1.3,
      emissive: new THREE.Color('#5C8FD8'),
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0,
      envMapIntensity: 1.15,
    });
    const pearlAccent = pearl.clone() as THREE.MeshPhysicalMaterial;
    pearlAccent.color = new THREE.Color('#F2F8FF');
    const gold = new THREE.MeshStandardMaterial({
      color: '#D8EBFA',
      roughness: 0.24,
      metalness: 0.58,
      emissive: new THREE.Color('#72C1FF'),
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0,
    });
    const hoof = new THREE.MeshStandardMaterial({
      color: '#A9CBE4',
      roughness: 0.34,
      metalness: 0.46,
      emissive: new THREE.Color('#5E9BCB'),
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0,
    });
    const eye = new THREE.MeshStandardMaterial({
      color: '#16101F',
      roughness: 0.12,
      metalness: 0.18,
      emissive: new THREE.Color('#6EC8FF'),
      emissiveIntensity: 0.62,
      transparent: true,
      opacity: 0,
    });
    const innerEar = new THREE.MeshBasicMaterial({
      color: '#CDEBFF',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const haloGold = new THREE.MeshBasicMaterial({
      color: '#BDE7FF',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const haloViolet = new THREE.MeshBasicMaterial({
      color: '#A7A0FF',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    return { pearl, pearlAccent, gold, hoof, eye, innerEar, haloGold, haloViolet };
  }, []);

  const trailData = useMemo(() => {
    const positions = new Float32Array(trailCount * 3);
    const colors = new Float32Array(trailCount * 3);
    const sizes = new Float32Array(trailCount);
    const baseSizes = new Float32Array(trailCount);
    const alphas = new Float32Array(trailCount);
    const lives = new Float32Array(trailCount);
    const maxLives = new Float32Array(trailCount);
    const velocities = new Float32Array(trailCount);
    const phases = new Float32Array(trailCount);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
    const palette = TRAIL_COLORS.map(color => new THREE.Color(color));
    return { positions, colors, sizes, baseSizes, alphas, lives, maxLives, velocities, phases, geometry, palette, next: 0, accumulator: 0 };
  }, [trailCount]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    const mixer = new THREE.AnimationMixer(rig);
    const idle = mixer.clipAction(buildIdleClip());
    const walk = mixer.clipAction(buildWalkClip());
    idle.play();
    walk.play();
    walk.setEffectiveWeight(0);
    actionsRef.current = { mixer, idle, walk };
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      actionsRef.current = null;
    };
  }, []);

  useFrame((state, delta) => {
    const root = rootRef.current;
    const veilMaterial = veilMaterialRef.current;
    if (!root || !veilMaterial) return;
    const time = state.clock.elapsedTime;
    const target = active ? 1 : 0;
    progressRef.current = MathUtils.damp(progressRef.current, target, 1.62, delta);
    const progress = MathUtils.clamp(progressRef.current, 0, 1);
    const reveal = MathUtils.smoothstep(progress, 0.18, 0.94);
    const gathering = Math.sin(Math.PI * Math.min(1, progress / 0.85));

    const walkTarget = active ? MathUtils.smoothstep(progress, 0.58, 0.95) : 0;
    walkWeightRef.current = MathUtils.damp(walkWeightRef.current, walkTarget, 7.5, delta);
    const walkWeight = walkWeightRef.current;
    if (active && progress > 0.78) walkTimeRef.current += delta * 0.58 * walkWeight;
    const stride = walkTimeRef.current;
    const lateralCenter = compact ? MOBILE_LATERAL_CENTER : DESKTOP_LATERAL_CENTER;
    const lateralAmplitude = compact ? MOBILE_LATERAL_AMPLITUDE : DESKTOP_LATERAL_AMPLITUDE;
    const depthCenter = compact ? MOBILE_DEPTH_CENTER : DESKTOP_DEPTH_CENTER;
    const depthAmplitude = compact ? MOBILE_DEPTH_AMPLITUDE : DESKTOP_DEPTH_AMPLITUDE;
    const lateral = lateralCenter + Math.sin(stride) * lateralAmplitude;
    const depth = depthCenter + Math.cos(stride) * depthAmplitude;
    const lateralVelocity = Math.cos(stride) * lateralAmplitude;
    const depthVelocity = -Math.sin(stride) * depthAmplitude;
    const cameraAzimuth = Math.atan2(camera.position.x, camera.position.z);
    const rightX = Math.cos(cameraAzimuth);
    const rightZ = -Math.sin(cameraAzimuth);
    const towardX = Math.sin(cameraAzimuth);
    const towardZ = Math.cos(cameraAzimuth);
    const positionX = rightX * lateral + towardX * depth;
    const positionZ = rightZ * lateral + towardZ * depth;
    const velocityX = rightX * lateralVelocity + towardX * depthVelocity;
    const velocityZ = rightZ * lateralVelocity + towardZ * depthVelocity;
    const desiredYaw = Math.atan2(-velocityZ, velocityX);
    const yawDifference = Math.atan2(
      Math.sin(desiredYaw - yawRef.current),
      Math.cos(desiredYaw - yawRef.current)
    );
    yawRef.current += yawDifference * (1 - Math.exp(-delta * 2.35));
    const yaw = yawRef.current;

    root.visible = progress > 0.008;
    root.position.set(positionX, GROUND_Y, positionZ);
    root.rotation.y = yaw;
    root.rotation.z = Math.sin(time * 1.1) * 0.012 * walkWeight;
    const emergenceScale = 0.96 + 0.22 * reveal;
    root.scale.setScalar(emergenceScale);

    const actions = actionsRef.current;
    if (actions) {
      actions.walk.setEffectiveWeight(walkWeight);
      actions.idle.setEffectiveWeight(1);
      actions.mixer.update(delta);
    }

    const antlerPulse = antlerPulseRef.current?.scale.x ?? 1;
    const antlerShimmer = 0.68 + antlerPulse * 0.5 + Math.sin(time * 2.8) * 0.06;
    materials.pearl.opacity = reveal * 0.9;
    materials.pearlAccent.opacity = reveal * 0.92;
    materials.gold.opacity = reveal;
    materials.hoof.opacity = reveal;
    materials.eye.opacity = reveal;
    materials.innerEar.opacity = reveal * 0.72;
    materials.pearl.depthWrite = reveal > 0.44;
    materials.pearlAccent.depthWrite = reveal > 0.44;
    materials.gold.depthWrite = reveal > 0.24;
    materials.hoof.depthWrite = reveal > 0.24;
    materials.eye.depthWrite = reveal > 0.24;
    materials.pearl.emissiveIntensity = reveal * (0.16 + 0.04 * Math.sin(time * 1.35));
    materials.pearlAccent.emissiveIntensity = reveal * (0.18 + 0.045 * Math.sin(time * 1.35 + 0.6));
    materials.gold.emissiveIntensity = reveal * antlerShimmer;

    if (haloGroupRef.current) {
      haloGroupRef.current.rotation.y = time * 0.28;
      const haloScale = 0.74 + progress * 0.56 + gathering * 0.56;
      haloGroupRef.current.scale.setScalar(haloScale);
    }
    materials.haloGold.opacity = reveal * 0.24 + gathering * 0.72;
    materials.haloViolet.opacity = reveal * 0.18 + gathering * 0.56;

    if (bodyHaloRef.current) {
      const material = bodyHaloRef.current.material as THREE.SpriteMaterial;
      material.opacity = MathUtils.clamp(reveal * 0.065 + gathering * 0.38, 0, 0.56);
      const haloScale = 5.0 + gathering * 2.6 + Math.sin(time * 1.4) * 0.22;
      bodyHaloRef.current.scale.set(haloScale, haloScale, 1);
    }
    if (purpleLightRef.current) purpleLightRef.current.intensity = reveal * (0.15 + gathering * 0.65);
    if (goldLightRef.current) goldLightRef.current.intensity = reveal * (0.18 + antlerPulse * 0.5 + gathering * 0.8);

    veilMaterial.uTime = time;
    veilMaterial.uProgress = progress;
    veilMaterial.uDeerPos.copy(root.position);
    veilMaterial.uDeerAngle = yaw;
    veilMaterial.uPixelRatio = pixelRatio;

    if (trailMaterialRef.current) trailMaterialRef.current.uPixelRatio = pixelRatio;
    const trail = trailData;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    if (active && progress > 0.8) {
      trail.accumulator += delta;
      while (trail.accumulator >= 0.058) {
        trail.accumulator -= 0.058;
        for (const footZ of [-0.4, 0.4]) {
          const slot = trail.next;
          trail.next = (trail.next + 1) % trailCount;
          const offset = slot * 3;
          const localX = -0.86 + (Math.random() - 0.5) * 0.14;
          const localZ = footZ + (Math.random() - 0.5) * 0.14;
          trail.positions[offset] = root.position.x + localX * c + localZ * s + (Math.random() - 0.5) * 0.1;
          trail.positions[offset + 1] = root.position.y + 0.055 + Math.random() * 0.08;
          trail.positions[offset + 2] = root.position.z - localX * s + localZ * c + (Math.random() - 0.5) * 0.1;
          const color = trail.palette[Math.random() < 0.72 ? (Math.random() < 0.5 ? 0 : 1) : Math.random() < 0.5 ? 2 : 3];
          trail.colors[offset] = color.r;
          trail.colors[offset + 1] = color.g;
          trail.colors[offset + 2] = color.b;
          trail.baseSizes[slot] = 0.9 + Math.random() * 1.25;
          trail.sizes[slot] = trail.baseSizes[slot] * 0.65;
          trail.maxLives[slot] = 2.2 + Math.random() * 0.85;
          trail.lives[slot] = trail.maxLives[slot];
          trail.velocities[slot] = 0.12 + Math.random() * 0.15;
          trail.phases[slot] = Math.random() * Math.PI * 2;
          trail.alphas[slot] = 0;
        }
      }
    } else {
      trail.accumulator = Math.min(trail.accumulator, 0.058);
    }

    for (let index = 0; index < trailCount; index++) {
      if (trail.lives[index] <= 0) {
        trail.alphas[index] = 0;
        trail.sizes[index] = 0;
        continue;
      }
      trail.lives[index] -= delta;
      if (trail.lives[index] <= 0) {
        trail.alphas[index] = 0;
        trail.sizes[index] = 0;
        continue;
      }
      const age = 1 - trail.lives[index] / trail.maxLives[index];
      const offset = index * 3;
      trail.positions[offset + 1] += trail.velocities[index] * delta;
      trail.positions[offset] += Math.sin(time * 1.8 + trail.phases[index]) * 0.055 * delta;
      trail.alphas[index] = Math.pow(Math.max(0, Math.sin(Math.PI * age)), 1.15) * 0.92;
      trail.sizes[index] = trail.baseSizes[index] * (0.65 + age * 0.72);
    }
    trail.geometry.attributes.position.needsUpdate = true;
    trail.geometry.attributes.aColor.needsUpdate = true;
    trail.geometry.attributes.aSize.needsUpdate = true;
    trail.geometry.attributes.aAlpha.needsUpdate = true;
  });

  return (
    <>
      <group ref={rootRef} name="MagicReindeerRoot" visible={false}>
        <group ref={rigRef} name="DeerRig">
          <group name="BodyBreath">
            <mesh geometry={geometries.body} material={materials.pearl} position={[0, 2.17, 0]} rotation={[0, 0, Math.PI / 2]} scale={[1.06, 1, 0.9]} castShadow={!compact} />
            <mesh geometry={geometries.sphere} material={materials.pearl} position={[0.94, 2.26, 0]} scale={[0.5, 0.67, 0.54]} castShadow={!compact} />
            <mesh geometry={geometries.neck} material={materials.pearlAccent} position={[1.08, 2.76, 0]} rotation={[0, 0, -0.66]} castShadow={!compact} />
          </group>

          <group name="HeadRig" position={HEAD_POSITION}>
            <mesh geometry={geometries.sphere} material={materials.pearl} scale={[0.48, 0.36, 0.34]} castShadow={!compact} />
            <mesh geometry={geometries.sphere} material={materials.pearlAccent} position={[0.25, -0.03, 0]} scale={[0.36, 0.3, 0.3]} castShadow={!compact} />
            <mesh geometry={geometries.sphere} material={materials.pearlAccent} position={[0.5, -0.15, 0]} scale={[0.38, 0.22, 0.24]} castShadow={!compact} />
            <mesh geometry={geometries.sphere} material={materials.hoof} position={[0.84, -0.15, 0]} scale={[0.11, 0.1, 0.14]} />

            {[1, -1].map(side => (
              <group key={side} position={[-0.06, 0.27, side * 0.27]} rotation={[side * 0.55, -0.14, -0.26]}>
                <mesh geometry={geometries.sphere} material={materials.pearlAccent} scale={[0.14, 0.34, 0.078]} castShadow={!compact} />
                <mesh geometry={geometries.sphere} material={materials.innerEar} position={[0.045, 0.02, side * 0.025]} scale={[0.07, 0.225, 0.036]} />
              </group>
            ))}

            <group name="EyeLeft" position={[0.27, 0.085, -0.295]}>
              <mesh geometry={geometries.eyes} material={materials.eye} scale={[1, 1, 0.7]} />
            </group>
            <group name="EyeRight" position={[0.27, 0.085, 0.295]}>
              <mesh geometry={geometries.eyes} material={materials.eye} scale={[1, 1, 0.7]} />
            </group>

            {geometries.antlers.map((geometry, index) => (
              <mesh key={index} geometry={geometry} material={materials.gold} castShadow={!compact} />
            ))}
            <group ref={antlerPulseRef} name="AntlerPulse" />
          </group>

          {LEG_DEFINITIONS.map(leg => (
            <group key={leg.name} name={leg.name} position={leg.position}>
              <mesh geometry={geometries.upperLeg} material={materials.pearlAccent} position={[0, -0.47, 0]} castShadow={!compact} />
              <group name={leg.shinName} position={[0, -0.9, 0]}>
                <mesh geometry={geometries.sphere} material={materials.pearlAccent} scale={[0.13, 0.13, 0.13]} castShadow={!compact} />
                <mesh geometry={geometries.lowerLeg} material={materials.pearl} position={[0, -0.42, 0]} castShadow={!compact} />
                <mesh geometry={geometries.sphere} material={materials.hoof} position={[0.035, -0.86, 0]} scale={[0.16, 0.1, 0.16]} />
              </group>
            </group>
          ))}

          <group name="TailRig" position={[-1.28, 2.4, 0]}>
            <mesh geometry={geometries.sphere} material={materials.pearlAccent} rotation={[0, 0, 0.34]} scale={[0.17, 0.3, 0.15]} castShadow={!compact} />
          </group>
        </group>

        <group ref={haloGroupRef}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} material={materials.haloGold}>
            <torusGeometry args={[2.08, 0.032, 8, 96]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]} material={materials.haloViolet}>
            <torusGeometry args={[2.62, 0.024, 8, 96]} />
          </mesh>
        </group>

        <sprite ref={bodyHaloRef} position={[0, 3.15, 0]} scale={[6.1, 6.1, 1]}>
          <spriteMaterial map={auraTexture} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>

        <pointLight ref={purpleLightRef} position={[0.5, 2.7, 0.8]} color="#9FD8FF" intensity={0} distance={14} decay={2} />
        <pointLight ref={goldLightRef} position={[1.5, 5.1, 0.3]} color="#C8E8FF" intensity={0} distance={14} decay={2} />
      </group>

      <points geometry={veilGeometry} frustumCulled={false} renderOrder={2}>
        <reindeerVeilMaterial ref={veilMaterialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </points>

      <points geometry={trailData.geometry} frustumCulled={false} renderOrder={2}>
        <reindeerTrailMaterial ref={trailMaterialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </points>
    </>
  );
};
