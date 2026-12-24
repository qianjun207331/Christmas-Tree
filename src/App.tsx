import { useState, useMemo, useRef, useEffect, useCallback, useImperativeHandle, Suspense } from 'react';
import type { CSSProperties, ElementRef, Ref } from 'react';
import { Canvas, useFrame, useThree, extend } from '@react-three/fiber';
import type { Object3DNode } from '@react-three/fiber';
import {
  OrbitControls,
  Environment,
  PerspectiveCamera,
  shaderMaterial,
  Stars,
  Sparkles,
  useTexture
} from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
import * as random from 'maath/random';
import { GestureRecognizer, FilesetResolver } from "@mediapipe/tasks-vision";
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { createHandInteraction, readHand } from './handInteraction';
import { createDualHandInteraction, readDualHand } from './dualHandInteraction';
import type { ObservedHand } from './dualHandInteraction';
import { MagicReindeer } from './MagicReindeer';
import { FairyLights, GoldenMagicParticles, LightParticles, ParticleDeer } from './lightEffects';
import { Snowfall, VolumetricBeam, WishBurst, WonderlandBackdrop, WonderlandFloor } from './atmosphere';
import PhotoViewer from './PhotoViewer';
import type { WishPhase } from './wishTypes';
import visionLoader from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import visionWasm from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import visionLoaderNoSimd from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url';
import visionWasmNoSimd from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url';

const bodyPhotoPaths = [
  'gifts.png',
  'wreath.png',
  'gingerbread.png',
  'snow-globe.png',
  'ornament.png',
].map(name => `${import.meta.env.BASE_URL}photos/${name}`);

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#0A413F',
    gold: '#F1D18E',
    champagne: '#FFE8BD',
    silver: '#E9F5FF',
    red: '#7D2638',
    green: '#15504B',
    white: '#F5FBFF',
    warmLight: '#FFE3B4',
    iceBlue: '#A9DCFF',
    lights: ['#A9DCFF', '#F0F8FF', '#FFE6B4', '#72C8FF', '#D9CCFF'],
    borders: ['#EDF7FF', '#D8ECFF', '#E6E3FF', '#C7E4FA', '#F4FAFF', '#BFDDF7', '#E5F2FF'],
    giftColors: ['#2F5F92', '#8EC9F2', '#E6F2FA', '#7B7DC7', '#B8DDF5', '#D8C1A3'],
    candyColors: ['#A6D8F5', '#F4FAFF']
  },
  counts: {
    foliage: 15000,
    ornaments: 300,
    elements: 130,
    lights: 330
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    body: bodyPhotoPaths
  }
};

// --- Shader Material (Foliage) ---
const FoliageMaterial = shaderMaterial(
  { uTime: 0, uColor: new THREE.Color(CONFIG.colors.emerald), uProgress: 0 },
  `uniform float uTime; uniform float uProgress; attribute vec3 aTargetPos; attribute float aRandom;
  varying vec2 vUv; varying float vMix; varying float vRandom;
  float cubicInOut(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - 4.0 * pow(1.0 - t, 3.0); }
  void main() {
    vUv = uv;
    vRandom = aRandom;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float t = cubicInOut(uProgress);
    vec3 finalPos = mix(position, aTargetPos + noise, t);
    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_PointSize = (60.0 * (1.0 + aRandom)) / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    vMix = t;
  }`,
  `uniform vec3 uColor; varying float vMix; varying float vRandom;
  void main() {
    float r = distance(gl_PointCoord, vec2(0.5)); if (r > 0.5) discard;
    vec3 finalColor = mix(uColor * 0.28, uColor * 1.38, vMix);
    finalColor += vec3(0.035, 0.03, 0.012) * smoothstep(0.82, 1.0, vRandom) * vMix;
    gl_FragColor = vec4(finalColor, 1.0);
  }`
);
extend({ FoliageMaterial });

type FoliageShader = InstanceType<typeof FoliageMaterial> & { uTime: number; uProgress: number };

declare module '@react-three/fiber' {
  interface ThreeElements {
    foliageMaterial: Object3DNode<FoliageShader, typeof FoliageMaterial>;
  }
}

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height; const rBase = CONFIG.tree.radius;
  const y = (Math.random() * h) - (h / 2); const normalizedY = (y + (h/2)) / h;
  const currentRadius = rBase * (1 - normalizedY); const theta = Math.random() * Math.PI * 2;
  const r = Math.random() * currentRadius;
  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Component: Foliage ---
const Foliage = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<FoliageShader>(null);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const spherePoints = random.inSphere(new Float32Array(count * 3), { radius: 25 }) as Float32Array;
    for (let i = 0; i < count; i++) {
      positions[i*3] = spherePoints[i*3]; positions[i*3+1] = spherePoints[i*3+1]; positions[i*3+2] = spherePoints[i*3+2];
      const [tx, ty, tz] = getTreePosition();
      targetPositions[i*3] = tx; targetPositions[i*3+1] = ty; targetPositions[i*3+2] = tz;
      randoms[i] = Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame((rootState, delta) => {
    if (materialRef.current) {
      materialRef.current.uTime = rootState.clock.elapsedTime;
      const targetProgress = state === 'FORMED' ? 1 : 0;
      materialRef.current.uProgress = MathUtils.damp(materialRef.current.uProgress, targetProgress, 1.5, delta);
    }
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
      </bufferGeometry>
      <foliageMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Component: Photo Ornaments (Instanced Cream-and-Gold Memory Cards) ---
type PhotoPicker = (point: { x: number; y: number }) => number | undefined;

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

const MEMORY_CARD_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const MEMORY_CARD_FRAGMENT = `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uChampagne;
  uniform vec3 uCream;
  uniform vec3 uCreamShade;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x;
    vec2 card = vec2(uv.x, uv.y * 1.2);
    float edge = min(min(card.x, 1.0 - card.x), min(card.y, 1.2 - card.y));
    float outerRim = 1.0 - smoothstep(0.018, 0.038, edge);

    vec2 point = vec2(uv.x - 0.5, (uv.y - 0.5) * 1.2);
    vec2 photoCenter = vec2(0.0, 0.04);
    vec2 photoHalf = vec2(0.39);
    vec2 delta = abs(point - photoCenter) - photoHalf;
    float photoDistance = length(max(delta, 0.0)) + min(max(delta.x, delta.y), 0.0);
    float insidePhoto = 1.0 - smoothstep(-0.006, 0.002, photoDistance);
    float goldBevel = 1.0 - smoothstep(0.01, 0.027, abs(photoDistance));

    vec2 photoUv = (point - photoCenter) / (photoHalf * 2.0) + 0.5;
    vec3 photo = texture2D(uMap, clamp(photoUv, 0.0, 1.0)).rgb;
    float sheen = 0.5 + 0.5 * sin((card.x + card.y) * 2.7 - uTime * 0.2);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;

    vec3 frame = mix(uCreamShade, uCream, 0.66 + 0.34 * sheen);
    frame += grain * 0.012;
    vec3 color = frame;
    color = mix(color, uChampagne, goldBevel * 0.92);
    color = mix(color, uChampagne, outerRim * 0.95);
    color = mix(color, photo * (0.94 + sheen * 0.04), insidePhoto);
    color += uChampagne * (outerRim * 0.24 + goldBevel * 0.2) * (0.7 + 0.3 * sheen);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const PhotoOrnaments = ({ state, aiming, pickerRef, onPhoto }: {
  state: 'CHAOS' | 'FORMED';
  aiming: boolean;
  pickerRef: Ref<PhotoPicker>;
  onPhoto: (index: number) => void;
}) => {
  const textures = useTexture(CONFIG.photos.body);
  const count = CONFIG.counts.ornaments;
  const camera = useThree(current => current.camera);
  const width = useThree(current => current.size.width);
  const compact = width < 700;
  const meshesRef = useRef<Array<THREE.InstancedMesh | null>>([]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const cardGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1.2), []);
  const materials = useMemo(() => {
    const champagne = new THREE.Color('#9FD3FA');
    const cream = new THREE.Color('#EEF5FB');
    const creamShade = new THREE.Color('#A8BDD1');
    return textures.map(texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      return new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: texture },
          uTime: { value: 0 },
          uChampagne: { value: champagne },
          uCream: { value: cream },
          uCreamShade: { value: creamShade },
        },
        vertexShader: MEMORY_CARD_VERTEX,
        fragmentShader: MEMORY_CARD_FRAGMENT,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
    });
  }, [textures]);

  const data = useMemo(() => {
    const random = createSeededRandom(0x5A7057);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const height = CONFIG.tree.height;
    const radiusBase = CONFIG.tree.radius;
    return new Array(count).fill(0).map((_, index) => {
      const chaosPos = new THREE.Vector3(
        (random() - 0.5) * 72,
        (random() - 0.5) * 64,
        (random() - 0.5) * 62
      );
      const fraction = (index + 0.5) / count;
      const normalizedY = 1 - Math.sqrt(Math.max(0, 1 - fraction));
      const y = -height / 2 + 0.9 + normalizedY * (height - 1.8);
      const theta = index * goldenAngle + (random() - 0.5) * 0.34;
      const radial = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
      const normal = new THREE.Vector3(
        Math.cos(theta) * height,
        radiusBase,
        Math.sin(theta) * height
      ).normalize();
      const coneRadius = radiusBase * (1 - normalizedY);
      const targetPos = radial.clone().multiplyScalar(coneRadius + 0.74 + (index % 3 === 0 ? 0.12 : 0));
      targetPos.y = y;

      const tier = random();
      const scale = tier < 0.06
        ? 0.9 + random() * 0.14
        : tier < 0.3
          ? 0.67 + random() * 0.13
          : 0.45 + random() * 0.16;
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      const chaosQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        random() * Math.PI * 2,
        random() * Math.PI * 2,
        random() * Math.PI * 2
      ));
      const rotationSpeed = new THREE.Vector3(
        (random() - 0.5) * 0.9,
        (random() - 0.5) * 0.75,
        (random() - 0.5) * 0.9
      );

      return {
        chaosPos,
        targetPos,
        currentPos: chaosPos.clone(),
        chaosQuat,
        targetQuat,
        currentQuat: chaosQuat.clone(),
        rotationSpeed,
        scale,
        weight: 0.7 + random() * 0.55,
        hoverMix: 0,
        textureIndex: index % textures.length,
        floatPhase: random() * Math.PI * 2,
        floatSpeed: 0.42 + random() * 0.46,
        floatAmplitude: 0.055 + random() * 0.065,
        wobbleAmplitude: 0.038 + random() * 0.032,
        radial,
        normal,
      };
    });
  }, [count, textures.length]);

  const groups = useMemo(() => {
    const grouped = Array.from({ length: textures.length }, () => [] as number[]);
    data.forEach((item, ornamentIndex) => grouped[item.textureIndex].push(ornamentIndex));
    return grouped;
  }, [data, textures.length]);

  const slotByOrnament = useMemo(() => {
    const slots = new Array<number>(count).fill(0);
    groups.forEach(ids => ids.forEach((ornamentIndex, slot) => {
      slots[ornamentIndex] = slot;
    }));
    return slots;
  }, [count, groups]);

  const temps = useMemo(() => ({
    position: new THREE.Vector3(),
    offset: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    spin: new THREE.Quaternion(),
    wobble: new THREE.Quaternion(),
    euler: new THREE.Euler(),
    scale: new THREE.Vector3(),
    matrix: new THREE.Matrix4(),
  }), []);

  const writeInstanceMatrix = (ornamentIndex: number) => {
    const item = data[ornamentIndex];
    const mesh = meshesRef.current[item.textureIndex];
    if (!mesh) return;
    temps.matrix.compose(temps.position, temps.quaternion, temps.scale);
    mesh.setMatrixAt(slotByOrnament[ornamentIndex], temps.matrix);
  };

  useEffect(() => {
    data.forEach((item, ornamentIndex) => {
      temps.position.copy(item.currentPos);
      temps.quaternion.copy(item.currentQuat);
      temps.scale.setScalar(item.scale);
      writeInstanceMatrix(ornamentIndex);
    });
    meshesRef.current.forEach(mesh => {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    });
    return () => {
      document.body.style.cursor = '';
    };
  // The temporary vectors in `temps` are stable for the component lifetime.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, slotByOrnament]);

  useImperativeHandle(pickerRef, () => {
    const raycaster = new THREE.Raycaster();
    return point => {
      camera.updateWorldMatrix(true, false);
      const meshes = meshesRef.current.filter((mesh): mesh is THREE.InstancedMesh => mesh !== null);
      raycaster.setFromCamera(new THREE.Vector2(point.x * 2 - 1, 1 - point.y * 2), camera);
      const hit = raycaster.intersectObjects(meshes, false)[0];
      if (!hit || hit.instanceId === undefined) return undefined;
      const ornamentIds = hit.object.userData.ornamentIds as number[] | undefined;
      const ornamentIndex = ornamentIds?.[hit.instanceId];
      return ornamentIndex === undefined ? undefined : data[ornamentIndex]?.textureIndex;
    };
  }, [camera, data]);

  useFrame((stateObject, delta) => {
    if (aiming) return;
    const isFormed = state === 'FORMED';
    const time = stateObject.clock.elapsedTime;
    materials.forEach(material => {
      material.uniforms.uTime.value = time;
    });

    data.forEach((item, ornamentIndex) => {
      if (isFormed) {
        item.currentPos.lerp(item.targetPos, 1 - Math.exp(-delta * 1.65 * item.weight));
        item.currentQuat.slerp(item.targetQuat, 1 - Math.exp(-delta * 2.7));
        item.hoverMix = MathUtils.damp(item.hoverMix, hoveredIndex === ornamentIndex ? 1 : 0, 10, delta);

        const floatPhase = time * item.floatSpeed + item.floatPhase;
        temps.offset.copy(item.normal).multiplyScalar(Math.sin(floatPhase) * item.floatAmplitude);
        temps.offset.y += Math.cos(floatPhase * 0.78) * item.floatAmplitude * 0.65;
        temps.position.copy(item.currentPos).add(temps.offset);
        temps.euler.set(
          Math.sin(floatPhase * 0.9) * item.wobbleAmplitude,
          Math.sin(floatPhase * 0.56) * item.wobbleAmplitude * 0.8,
          Math.cos(floatPhase * 0.74) * item.wobbleAmplitude
        );
        temps.wobble.setFromEuler(temps.euler);
        temps.quaternion.copy(item.currentQuat).multiply(temps.wobble);
        temps.scale.setScalar(item.scale * (1 + item.hoverMix * 0.3));
      } else {
        item.currentPos.lerp(item.chaosPos, 1 - Math.exp(-delta * 1.02));
        item.hoverMix = MathUtils.damp(item.hoverMix, 0, 8, delta);
        temps.euler.set(
          item.rotationSpeed.x * delta,
          item.rotationSpeed.y * delta,
          item.rotationSpeed.z * delta
        );
        temps.spin.setFromEuler(temps.euler);
        item.currentQuat.multiply(temps.spin);
        temps.position.copy(item.currentPos);
        temps.quaternion.copy(item.currentQuat);
        temps.scale.setScalar(item.scale);
      }
      writeInstanceMatrix(ornamentIndex);
    });

    meshesRef.current.forEach(mesh => {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <>
      {groups.map((ornamentIds, textureIndex) => (
        <instancedMesh
          key={textureIndex}
          ref={mesh => { meshesRef.current[textureIndex] = mesh; }}
          args={[cardGeometry, materials[textureIndex], ornamentIds.length]}
          frustumCulled={false}
          castShadow={!compact}
          userData={{ ornamentIds }}
          onPointerOver={event => {
            event.stopPropagation();
            if (event.instanceId === undefined) return;
            const ornamentIndex = ornamentIds[event.instanceId];
            if (ornamentIndex !== undefined) {
              setHoveredIndex(ornamentIndex);
              document.body.style.cursor = 'pointer';
            }
          }}
          onPointerOut={() => {
            setHoveredIndex(null);
            document.body.style.cursor = '';
          }}
          onClick={event => {
            if (event.delta > 4) return;
            event.stopPropagation();
            if (event.instanceId === undefined) return;
            const ornamentIndex = ornamentIds[event.instanceId];
            if (ornamentIndex !== undefined) onPhoto(data[ornamentIndex].textureIndex);
          }}
        />
      ))}
    </>
  );
};

// --- Component: Christmas Elements ---
const ChristmasElements = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.elements;
  const groupRef = useRef<THREE.Group>(null);
  const compact = useThree(current => current.size.width < 700);

  const boxGeometry = useMemo(() => new THREE.BoxGeometry(0.62, 0.62, 0.62), []);
  const sphereGeometry = useMemo(() => new THREE.SphereGeometry(0.43, 18, 18), []);
  const caneGeometry = useMemo(() => new THREE.CylinderGeometry(0.115, 0.115, 1.05, 10), []);
  const materials = useMemo(() => CONFIG.colors.giftColors.map(color => new THREE.MeshStandardMaterial({
    color,
    roughness: 0.26,
    metalness: 0.68,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.16,
  })), []);

  const data = useMemo(() => {
    const random = createSeededRandom(0xC0FFEE);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    return new Array(count).fill(0).map((_, index) => {
      const chaosPos = new THREE.Vector3(
        (random() - 0.5) * 64,
        (random() - 0.5) * 60,
        (random() - 0.5) * 58
      );
      const h = CONFIG.tree.height;
      const fraction = (index + 0.5) / count;
      const normalizedY = 1 - Math.sqrt(Math.max(0, 1 - fraction));
      const y = -h / 2 + 0.65 + normalizedY * (h - 1.2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = rBase * (1 - normalizedY) + 0.18;
      const theta = index * goldenAngle + 0.7 + (random() - 0.5) * 0.28;

      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const type = index % 3;
      const colorIndex = (index * 3 + Math.floor(random() * 2)) % CONFIG.colors.giftColors.length;
      const scale = type === 0
        ? 0.62 + random() * 0.2
        : type === 1
          ? 0.56 + random() * 0.22
          : 0.58 + random() * 0.18;

      const rotationSpeed = new THREE.Vector3(
        (random() - 0.5) * 1.25,
        (random() - 0.5) * 1.05,
        (random() - 0.5) * 1.25
      );
      return {
        type,
        colorIndex,
        chaosPos,
        targetPos,
        currentPos: chaosPos.clone(),
        scale,
        rotationSpeed,
        swayPhase: random() * Math.PI * 2,
        swaySpeed: 0.45 + random() * 0.45,
        chaosRotation: new THREE.Euler(random() * Math.PI, random() * Math.PI, random() * Math.PI),
      };
    });
  }, [count]);

  useFrame((stateObject, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObject.clock.elapsedTime;
    groupRef.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, 1 - Math.exp(-delta * (isFormed ? 2.05 : 1.1)));
      mesh.position.copy(objData.currentPos);
      if (isFormed) {
        const phase = time * objData.swaySpeed + objData.swayPhase;
        mesh.rotation.x = MathUtils.damp(mesh.rotation.x, Math.sin(phase) * 0.075, 2.4, delta);
        mesh.rotation.y = MathUtils.damp(mesh.rotation.y, Math.sin(phase * 0.55 + 1.2) * 0.08, 2.4, delta);
        mesh.rotation.z = MathUtils.damp(mesh.rotation.z, Math.cos(phase * 0.72) * 0.07, 2.4, delta);
      } else {
        mesh.rotation.x += delta * objData.rotationSpeed.x;
        mesh.rotation.y += delta * objData.rotationSpeed.y;
        mesh.rotation.z += delta * objData.rotationSpeed.z;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        const geometry = obj.type === 0 ? boxGeometry : obj.type === 1 ? sphereGeometry : caneGeometry;
        return (
          <mesh
            key={i}
            scale={[obj.scale, obj.scale, obj.scale]}
            geometry={geometry}
            material={materials[obj.colorIndex]}
            rotation={obj.chaosRotation}
            castShadow={!compact}
            receiveShadow
          />
        );
      })}
    </group>
  );
};

// --- Component: Top Star (Interactive Champagne-Gold Wishing Star) ---
const makeStarGlowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  const gradient = context.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 250, 234, 1)');
  gradient.addColorStop(0.18, 'rgba(255, 229, 181, 0.8)');
  gradient.addColorStop(0.46, 'rgba(178, 225, 255, 0.24)');
  gradient.addColorStop(1, 'rgba(112, 190, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const TopStar = ({ state, wishPhase, onWish }: {
  state: 'CHAOS' | 'FORMED';
  wishPhase: WishPhase;
  onWish: () => void;
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Sprite>(null);
  const rayARef = useRef<THREE.Sprite>(null);
  const rayBRef = useRef<THREE.Sprite>(null);
  const starLightRef = useRef<THREE.PointLight>(null);
  const [hovered, setHovered] = useState(false);
  const compact = useThree(current => current.size.width < 700);
  const camera = useThree(current => current.camera);
  const baseY = CONFIG.tree.height / 2 + 1.8;

  const glowTexture = useMemo(makeStarGlowTexture, []);
  const starShape = useMemo(() => {
    const shape = new THREE.Shape();
    const outerRadius = 1.34;
    const innerRadius = 0.62;
    const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }, []);

  const starGeometry = useMemo(() => new THREE.ExtrudeGeometry(starShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.08,
    bevelSegments: 3,
  }), [starShape]);

  const goldMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#E7C27A',
    emissive: '#D39B4E',
    emissiveIntensity: 0.68,
    roughness: 0.28,
    metalness: 0.7,
  }), []);

  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);

  useFrame((stateObject, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const time = stateObject.clock.elapsedTime;
    const formed = state === 'FORMED';
    const ritualLift = wishPhase === 'rising' || wishPhase === 'bloom' || wishPhase === 'message';
    const targetY = baseY + (ritualLift ? 4.35 : 0);
    group.position.y = MathUtils.damp(group.position.y, targetY, wishPhase === 'rising' ? 2.15 : 2.7, delta);
    group.position.x = Math.sin(time * 0.44) * 0.08 * (formed ? 1 : 0);

    const celebration = wishPhase === 'bloom' || wishPhase === 'message';
    const relighting = wishPhase === 'relighting';
    group.quaternion.copy(camera.quaternion);
    group.rotateY(Math.sin(time * (celebration ? 0.9 : 0.44)) * (celebration ? 0.16 : 0.1));
    group.rotateZ(Math.sin(time * 0.31) * 0.035);

    const baseScale = formed ? (hovered ? 1.08 : 1) : 0;
    const wishScale = celebration ? 1.25 : relighting ? 1.12 : 1;
    const scale = MathUtils.damp(group.scale.x, baseScale * wishScale, 4.2, delta);
    group.scale.setScalar(scale);

    const pulse = 0.5 + 0.5 * Math.sin(time * 2.15);
    goldMaterial.emissiveIntensity = 0.58 + pulse * 0.2 + (celebration ? 0.95 : 0) + (relighting ? 1.15 : 0);

    if (haloRef.current) {
      const material = haloRef.current.material as THREE.SpriteMaterial;
      const targetOpacity = formed ? 0.3 + pulse * 0.075 + (celebration ? 0.22 : 0) + (relighting ? 0.16 : 0) : 0;
      material.opacity = MathUtils.damp(material.opacity, targetOpacity, 3.2, delta);
      const haloScale = 6.4 + pulse * 0.7 + (celebration ? 3.6 : 0) + (relighting ? 2.0 : 0);
      haloRef.current.scale.set(haloScale, haloScale, 1);
    }
    if (rayARef.current) {
      const material = rayARef.current.material as THREE.SpriteMaterial;
      material.opacity = MathUtils.damp(material.opacity, formed ? 0.09 + pulse * 0.04 + (celebration ? 0.16 : 0) : 0, 3, delta);
      material.rotation = time * 0.12;
      const rayLength = 10.6 + pulse * 0.9 + (celebration ? 4.2 : 0);
      rayARef.current.scale.set(rayLength, 2.15 + pulse * 0.3, 1);
    }
    if (rayBRef.current) {
      const material = rayBRef.current.material as THREE.SpriteMaterial;
      material.opacity = MathUtils.damp(material.opacity, formed ? 0.08 + pulse * 0.035 + (celebration ? 0.14 : 0) : 0, 3, delta);
      material.rotation = -0.72 - time * 0.09;
      const rayLength = 9.8 + pulse * 0.85 + (celebration ? 3.8 : 0);
      rayBRef.current.scale.set(1.95 + pulse * 0.28, rayLength, 1);
    }
    if (starLightRef.current) {
      starLightRef.current.intensity = formed ? 17 + pulse * 9 + (celebration ? 34 : 0) + (relighting ? 28 : 0) : 0;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[0, baseY, 0]}
      onClick={event => {
        event.stopPropagation();
        if (state === 'FORMED' && wishPhase === 'idle') onWish();
      }}
      onPointerOver={event => {
        event.stopPropagation();
        if (state !== 'FORMED' || wishPhase !== 'idle') return;
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh geometry={starGeometry} material={goldMaterial} castShadow={!compact} />
      <sprite ref={haloRef} scale={[8.2, 8.2, 1]}>
        <spriteMaterial map={glowTexture} color="#CBE8FF" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite ref={rayARef} scale={[12.8, 2.2, 1]} rotation={[0, 0, 0.25]}>
        <spriteMaterial map={glowTexture} color="#D6EEFF" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite ref={rayBRef} scale={[1.95, 11.8, 1]} rotation={[0, 0, -0.72]}>
        <spriteMaterial map={glowTexture} color="#BFDFFF" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <pointLight ref={starLightRef} color="#FFE2AA" intensity={0} distance={24} decay={2} />
      <mesh>
        <sphereGeometry args={[2.55, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
};

// --- Main Scene Experience ---
const DESKTOP_CAMERA_POSITION: [number, number, number] = [0, 7.5, 59];
const MOBILE_CAMERA_POSITION: [number, number, number] = [0, 5, 84];

const Experience = ({ sceneState, rotationSpeed, aiming, deerVisible, magicReindeerActive, wishPhase, onWish, pickerRef, onPhoto }: {
  sceneState: 'CHAOS' | 'FORMED';
  rotationSpeed: number;
  aiming: boolean;
  deerVisible: boolean;
  magicReindeerActive: boolean;
  wishPhase: WishPhase;
  onWish: () => void;
  pickerRef: Ref<PhotoPicker>;
  onPhoto: (index: number) => void;
}) => {
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const compact = useThree(current => current.size.width < 700);

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const time = state.clock.elapsedTime;
    if (rotationSpeed !== 0) {
      controls.setAzimuthalAngle(controls.getAzimuthalAngle() + rotationSpeed);
    }
    const idleAndFormed = sceneState === 'FORMED' && !aiming && wishPhase === 'idle' && !magicReindeerActive;
    controls.target.x = MathUtils.damp(controls.target.x, idleAndFormed ? Math.sin(time * 0.17) * 0.34 : 0, 0.9, delta);
    controls.target.y = MathUtils.damp(controls.target.y, idleAndFormed ? Math.sin(time * 0.23) * 0.26 : 0, 0.9, delta);
    controls.autoRotate = idleAndFormed && rotationSpeed === 0;
    controls.autoRotateSpeed = 0.24;
    controls.enabled = wishPhase === 'idle';
    controls.update();
  });

  return (
    <>
      <PerspectiveCamera
        key={compact ? 'mobile-camera' : 'desktop-camera'}
        makeDefault
        position={compact ? MOBILE_CAMERA_POSITION : DESKTOP_CAMERA_POSITION}
        fov={compact ? 50 : 45}
      />
      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableZoom
        enableDamping
        dampingFactor={0.055}
        minDistance={30}
        maxDistance={compact ? 140 : 120}
        autoRotateSpeed={0.24}
        maxPolarAngle={Math.PI / 1.68}
      />

      <color attach="background" args={['#020713']} />
      <fog attach="fog" args={['#040B1C', 56, 152]} />
      <WonderlandBackdrop />
      <Stars radius={125} depth={64} count={compact ? 2400 : 5200} factor={3.1} saturation={0} fade speed={0.22} />
      <Snowfall />
      <VolumetricBeam />
      <Sparkles count={compact ? 180 : 360} scale={[96, 62, 88]} size={compact ? 2.0 : 2.7} speed={0.12} opacity={0.44} color="#B9DFFF" noise={1.1} />
      <Environment files={`${import.meta.env.BASE_URL}dikhololo_night_1k.hdr`} background={false} />

      <ambientLight intensity={0.34} color="#78B5E8" />
      <hemisphereLight args={['#A5DCFF', '#07152E', 0.62]} />
      <directionalLight
        castShadow={!compact}
        position={[15, 31, 18]}
        intensity={2.05}
        color="#CDEBFF"
        shadow-mapSize-width={compact ? 512 : 1024}
        shadow-mapSize-height={compact ? 512 : 1024}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={28}
        shadow-camera-bottom={-24}
        shadow-camera-near={1}
        shadow-camera-far={90}
        shadow-bias={-0.00045}
      />
      <pointLight position={[25, 25, 20]} intensity={150} color="#9ED9FF" distance={110} decay={2} />
      <pointLight position={[-27, 13, -20]} intensity={118} color="#8B82FF" distance={110} decay={2} />
      <pointLight position={[0, -16, 10]} intensity={68} color="#BFE6FF" distance={75} decay={2} />
      <pointLight position={[0, 14, 8]} intensity={38} color="#FFE2B0" distance={70} decay={2} />

      <group position={[0, -6, 0]}>
        <WonderlandFloor state={sceneState} />
        <Foliage state={sceneState} />
        <FairyLights state={sceneState} />
        <LightParticles state={sceneState} />
        <GoldenMagicParticles state={sceneState} />
        <Suspense fallback={null}>
          <PhotoOrnaments state={sceneState} aiming={aiming} pickerRef={pickerRef} onPhoto={onPhoto} />
          <ChristmasElements state={sceneState} />
          <TopStar state={sceneState} wishPhase={wishPhase} onWish={onWish} />
        </Suspense>
        <ParticleDeer visible={deerVisible} />
        <MagicReindeer active={magicReindeerActive} />
      </group>

      <WishBurst phase={wishPhase} />

      <EffectComposer>
        <Bloom luminanceThreshold={0.69} luminanceSmoothing={0.24} intensity={1.3} radius={0.76} mipmapBlur />
        <Vignette eskil={false} offset={0.22} darkness={0.78} />
      </EffectComposer>
    </>
  );
};

// --- Gesture Controller ---
const GestureController = ({ active, onHand, onHands, onStatus }: {
  active: boolean;
  onHand: (landmarks: NormalizedLandmark[] | undefined, pose: string | undefined, aspectRatio: number, now: number) => 'pinch' | 'ok' | undefined;
  onHands: (hands: ObservedHand[], aspectRatio: number, now: number) => void;
  onStatus: (status: string) => void;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const handlersRef = useRef({ onHand, onHands, onStatus });

  useEffect(() => {
    handlersRef.current = { onHand, onHands, onStatus };
  }, [onHand, onHands, onStatus]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!active) {
      handlersRef.current.onStatus('CAMERA OFF');
      return;
    }

    let recognizer: GestureRecognizer | undefined;
    let stream: MediaStream | undefined;
    let frame = 0;
    let lastVideoTime = -1;
    let cancelled = false;

    const release = () => {
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      stream = undefined;
      recognizer?.close();
      recognizer = undefined;
    };

    const predictWebcam = () => {
      if (!recognizer) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        const now = performance.now();
        const results = recognizer.recognizeForVideo(video, now);
        const aspectRatio = video.videoWidth / video.videoHeight;
        const landmarks = results.landmarks ?? [];
        const firstGesture = results.gestures[0]?.[0];
        const firstName = firstGesture && firstGesture.score > 0.4 ? firstGesture.categoryName : undefined;
        handlersRef.current.onHand(landmarks[0], firstName, aspectRatio, now);
        const observedHands: ObservedHand[] = landmarks.slice(0, 2).map((hand, index) => {
          const gesture = results.gestures[index]?.[0];
          return {
            landmarks: hand,
            pose: gesture && gesture.score > 0.4 ? gesture.categoryName : undefined,
          };
        });
        handlersRef.current.onHands(observedHands, aspectRatio, now);
      }
      frame = requestAnimationFrame(predictWebcam);
    };

    const setup = async () => {
      handlersRef.current.onStatus('CAMERA STARTING...');
      try {
        const simd = await FilesetResolver.isSimdSupported();
        if (cancelled) return;
        recognizer = await GestureRecognizer.createFromOptions({
          wasmLoaderPath: simd ? visionLoader : visionLoaderNoSimd,
          wasmBinaryPath: simd ? visionWasm : visionWasmNoSimd,
        }, {
          baseOptions: {
            modelAssetPath: `${import.meta.env.BASE_URL}gesture_recognizer.task`,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
        });
        if (cancelled) return release();
        handlersRef.current.onStatus('REQUESTING CAMERA...');
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (cancelled) return release();
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        handlersRef.current.onStatus('CAMERA READY');
        frame = requestAnimationFrame(predictWebcam);
      } catch (err) {
        release();
        if (!cancelled) handlersRef.current.onStatus(`ERROR: ${err instanceof Error ? err.message : 'CAMERA UNAVAILABLE'}`);
      }
    };

    if (typeof navigator.mediaDevices?.getUserMedia === 'function') void setup();
    else handlersRef.current.onStatus('ERROR: CAMERA UNAVAILABLE');
    return () => {
      cancelled = true;
      release();
    };
  }, [active]);

  return (
    <video ref={videoRef} style={{ opacity: 0, position: 'fixed', top: 0, right: 0, width: '1px', height: '1px', zIndex: -1, pointerEvents: 'none', transform: 'scaleX(-1)' }} playsInline muted autoPlay />
  );
};

// --- App Entry ---
export default function GrandTreeApp() {
  const [sceneState, setSceneState] = useState<'CHAOS' | 'FORMED'>('FORMED');
  const [rotationSpeed, setRotationSpeed] = useState(0);
  const [aiStatus, setAiStatus] = useState('CAMERA OFF');
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [aiming, setAiming] = useState(false);
  const [okDeerVisible, setOkDeerVisible] = useState(false);
  const [deerPreview, setDeerPreview] = useState(false);
  const [magicReindeerActive, setMagicReindeerActive] = useState(false);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [wishPhase, setWishPhase] = useState<WishPhase>('idle');
  const currentPhoto = useRef<number | null>(null);
  const pickerRef = useRef<PhotoPicker>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  const handState = useRef(createHandInteraction());
  const dualHandState = useRef(createDualHandInteraction());
  const okDeerVisibleRef = useRef(false);
  const magicReindeerActiveRef = useRef(false);
  const wishTimers = useRef<number[]>([]);
  const deerVisible = okDeerVisible || deerPreview;
  const wishInProgress = wishPhase !== 'idle';

  useEffect(() => () => {
    wishTimers.current.forEach(timer => window.clearTimeout(timer));
    wishTimers.current = [];
  }, []);

  useEffect(() => {
    handState.current = createHandInteraction();
    dualHandState.current = createDualHandInteraction();
    if (!cameraEnabled) {
      setAiStatus('CAMERA OFF');
      okDeerVisibleRef.current = false;
      setOkDeerVisible(false);
      setAiming(false);
      setRotationSpeed(0);
      if (reticleRef.current) reticleRef.current.hidden = true;
    } else {
      setAiStatus('CAMERA STARTING...');
    }
  }, [cameraEnabled]);

  const showPhoto = useCallback((index: number | null) => {
    currentPhoto.current = index;
    setPhotoIndex(index);
    setRotationSpeed(0);
  }, []);

  const stepPhoto = useCallback((direction: -1 | 1) => {
    const length = bodyPhotoPaths.length;
    if (currentPhoto.current !== null) showPhoto((currentPhoto.current + direction + length) % length);
  }, [showPhoto]);

  const toggleCamera = useCallback(() => {
    setCameraEnabled(enabled => !enabled);
  }, []);

  const setMagicReindeer = useCallback((next: boolean) => {
    magicReindeerActiveRef.current = next;
    setMagicReindeerActive(next);
    if (next) setSceneState('FORMED');
  }, []);

  const toggleMagicReindeer = useCallback(() => {
    if (wishPhase !== 'idle') return;
    setMagicReindeer(!magicReindeerActiveRef.current);
  }, [setMagicReindeer, wishPhase]);

  const startWish = useCallback(() => {
    if (sceneState !== 'FORMED' || wishPhase !== 'idle' || currentPhoto.current !== null || magicReindeerActiveRef.current) return;
    wishTimers.current.forEach(timer => window.clearTimeout(timer));
    wishTimers.current = [];
    setWishPhase('dimming');
    const schedule = (phase: WishPhase, delay: number) => {
      wishTimers.current.push(window.setTimeout(() => setWishPhase(phase), delay));
    };
    schedule('rising', 650);
    schedule('bloom', 1450);
    schedule('message', 2000);
    schedule('relighting', 5800);
    schedule('idle', 7200);
  }, [sceneState, wishPhase]);

  const toggleTreeState = useCallback(() => {
    if (wishPhase !== 'idle') return;
    if (sceneState === 'FORMED') {
      setDeerPreview(false);
      if (magicReindeerActiveRef.current) setMagicReindeer(false);
      setSceneState('CHAOS');
    } else {
      setSceneState('FORMED');
    }
  }, [sceneState, setMagicReindeer, wishPhase]);

  const handleHand = useCallback((landmarks: NormalizedLandmark[] | undefined, pose: string | undefined, aspectRatio: number, now: number): 'pinch' | 'ok' | undefined => {
    const viewing = currentPhoto.current !== null;
    if (wishPhase !== 'idle') {
      const reticle = reticleRef.current;
      if (reticle) reticle.hidden = true;
      setAiming(false);
      setRotationSpeed(0);
      return undefined;
    }
    const { aim, command, rotation, pinched, ok } = readHand(handState.current, landmarks, pose, aspectRatio, viewing, now);
    if (ok !== okDeerVisibleRef.current) {
      okDeerVisibleRef.current = ok;
      setOkDeerVisible(ok);
    }
    const reticle = reticleRef.current;
    if (reticle) {
      reticle.hidden = viewing || !aim;
      if (aim) {
        reticle.style.left = `${aim.x * 100}%`;
        reticle.style.top = `${aim.y * 100}%`;
        reticle.classList.toggle('pinched', pinched);
      }
    }
    setAiming(!!aim);
    setRotationSpeed(rotation);

    switch (command) {
      case 'grab': {
        const index = aim && pickerRef.current?.(aim);
        if (index !== undefined) showPhoto(index);
        break;
      }
      case 'close': showPhoto(null); break;
      case 'previous': stepPhoto(-1); break;
      case 'next': stepPhoto(1); break;
      case 'scatter':
        if (magicReindeerActiveRef.current) setMagicReindeer(false);
        setSceneState('CHAOS');
        break;
      case 'assemble': setSceneState('FORMED'); break;
    }
    return ok ? 'ok' : pinched ? 'pinch' : undefined;
  }, [setMagicReindeer, showPhoto, stepPhoto, wishPhase]);

  const handleHands = useCallback((hands: ObservedHand[], aspectRatio: number, now: number) => {
    if (wishPhase !== 'idle') return;
    const result = readDualHand(
      dualHandState.current,
      hands,
      aspectRatio,
      magicReindeerActiveRef.current,
      now
    );
    if (result.command === 'summon') setMagicReindeer(true);
    else if (result.command === 'dismiss') setMagicReindeer(false);
  }, [setMagicReindeer, wishPhase]);

  const cameraHint = aiStatus.includes('ERROR')
    ? 'Camera unavailable · use the Magic Reindeer button'
    : aiStatus === 'CAMERA READY'
      ? magicReindeerActive
        ? 'Open both hands to release the reindeer'
        : 'Palms together to summon · hands open to release'
      : aiStatus === 'REQUESTING CAMERA...'
        ? 'Waiting for camera permission…'
        : 'Preparing gesture magic…';

  return (
    <div className="app-shell" data-wish={wishPhase}>
      <div className="scene-layer">
        <Canvas
          dpr={[1, 1.8]}
          shadows="soft"
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
          }}
        >
          <Experience
            sceneState={sceneState}
            rotationSpeed={rotationSpeed}
            aiming={aiming || photoIndex !== null}
            deerVisible={deerVisible}
            magicReindeerActive={magicReindeerActive}
            wishPhase={wishPhase}
            onWish={startWish}
            pickerRef={pickerRef}
            onPhoto={showPhoto}
          />
        </Canvas>
      </div>

      <div className="ambient-grain" aria-hidden="true" />
      <GestureController active={cameraEnabled} onHand={handleHand} onHands={handleHands} onStatus={setAiStatus} />
      <div className="hand-reticle" ref={reticleRef} hidden aria-hidden="true" />
      <div
        className={`deer-status${deerVisible || magicReindeerActive ? ' visible' : ''}${magicReindeerActive ? ' magic' : ''}`}
        aria-hidden={!deerVisible && !magicReindeerActive}
      >
        {magicReindeerActive ? '✦ MAGIC REINDEER' : '✦ LIGHT DEER'}
      </div>
      <PhotoViewer photos={bodyPhotoPaths} index={photoIndex} onClose={() => showPhoto(null)} onStep={stepPhoto} />

      <header className="hero-title">
        <p className="hero-eyebrow">A TREE FULL OF LOVE</p>
        <h1>
          <span>CHRISTMAS</span>
          <span>MEMORIES</span>
        </h1>
        <p className="hero-caption">An immersive keepsake of light, wonder &amp; togetherness.</p>
      </header>

      <div className="camera-panel glass-panel">
        <button
          className={`camera-toggle${cameraEnabled ? ' active' : ''}${aiStatus.includes('ERROR') ? ' error' : ''}`}
          aria-pressed={cameraEnabled}
          onClick={toggleCamera}
        >
          <span className="camera-dot" aria-hidden="true" />
          <span>{cameraEnabled ? 'Turn Camera Off' : 'Enable Camera'}</span>
        </button>
        {cameraEnabled && (
          <span className={`camera-hint${aiStatus === 'CAMERA READY' ? ' ready' : ''}`} role="status">{cameraHint}</span>
        )}
      </div>

      <aside className="memories-panel glass-panel">
        <span className="panel-eyebrow">THE GALLERY</span>
        <button className="memory-button" onClick={() => showPhoto(0)} disabled={wishInProgress}>
          <span>Open Memories</span>
          <span className="memory-count">{CONFIG.counts.ornaments}</span>
        </button>
        <p className="panel-note">Five little worlds, wrapped in light.</p>
      </aside>

      <nav className="scene-controls glass-panel" aria-label="Scene controls">
        <button className="control-button primary" onClick={toggleTreeState} disabled={wishInProgress}>
          <span className="control-icon" aria-hidden="true">{sceneState === 'CHAOS' ? '✦' : '✧'}</span>
          <span>{sceneState === 'CHAOS' ? 'Assemble Tree' : 'Disperse'}</span>
        </button>
        <span className="control-divider" aria-hidden="true" />
        <button
          className="control-button accent"
          aria-pressed={deerPreview}
          disabled={wishInProgress || sceneState === 'CHAOS'}
          onClick={() => setDeerPreview(preview => !preview)}
        >
          <span aria-hidden="true">✦</span>
          <span>Light Deer</span>
        </button>
        <button
          className="control-button magic"
          aria-pressed={magicReindeerActive}
          disabled={wishInProgress}
          onClick={toggleMagicReindeer}
        >
          <span aria-hidden="true">✧</span>
          <span>Magic Reindeer</span>
        </button>
      </nav>

      <div className={`wish-hint${sceneState === 'FORMED' && wishPhase === 'idle' && photoIndex === null && !magicReindeerActive ? ' visible' : ''}`}>
        Click the star to make a wish
      </div>

      <div className="wish-overlay" aria-hidden="true" />
      <section className="wish-ceremony" aria-live="polite" aria-hidden={wishPhase !== 'bloom' && wishPhase !== 'message'}>
        {(wishPhase === 'bloom' || wishPhase === 'message') && (
          <div className="wish-bloom" aria-hidden="true">
            <span className="wish-aura" />
            {Array.from({ length: 28 }, (_, index) => (
              <span
                key={index}
                className="wish-spark"
                style={{
                  '--angle': `${(index / 28) * 360}deg`,
                  '--distance': `${150 + (index % 5) * 38}px`,
                  '--delay': `${(index % 7) * 34}ms`,
                  '--size': `${3 + (index % 4)}px`,
                } as CSSProperties}
              />
            ))}
          </div>
        )}
        <div className="wish-copy">
          <p className="wish-kicker">A WISH FOR YOU</p>
          <h2>愿所念皆星河<br />所愿皆成真</h2>
          <div className="wish-divider" aria-hidden="true"><span /></div>
          <p className="wish-message">愿灯火长明，所爱常伴，<br />所有回忆都被温柔收藏。</p>
          <p className="wish-signature">Merry Christmas · with all our love</p>
        </div>
      </section>
    </div>
  );
}
