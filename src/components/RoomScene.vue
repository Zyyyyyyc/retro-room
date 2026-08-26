<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import {
  GLTFLoader,
  type GLTF,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { InteractionGuide } from "./InteractionGuide";
import "./interaction-guide.css";

const MODEL_URL = "/models/room-blinds-final.glb";
// The source assets use the opposite filenames for the display and mouse.
const CRT_MAIN_UNIT_URL = "/models/crt_mouse.glb";
const CRT_KEYBOARD_URL = "/models/crt_key.glb";
const CRT_MOUSE_URL = "/models/crt_computer.glb";
const BOOKS_URL = "/models/books.glb";
const FILES_URL = "/models/files.glb";
const BOOK_URL = "/models/book.glb";
const GLASS_URL = "/models/glass-texture-optimized.glb";
// The flower and image assets are named in reverse in the source folder.
const FLOWER_URL = "/models/image.glb";
const EXTRA_MODEL_URL = "/models/flower.glb";
const CUP_URL = "/models/cup.glb";
const MODEL_PROP_URL = "/models/model.glb";

function createConfiguredGLTFLoader() {
  const loader = new GLTFLoader(assetLoadingManager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

const sceneConfig = {
  background: 0x030609,
  fallbackCamera: {
    position: new THREE.Vector3(-1.25, 1.05, 4.35),
    target: new THREE.Vector3(0.75, 1, 0),
    fov: 38,
    near: 0.05,
    far: 50,
  },
  cameraMoveSpeed: 3.5,
  crtComputer: {
    targetWidth: 0.9,
    leftInset: 1.3,
    backInset: 0.14,
    surfaceGap: 0.004,
  },
  crtKeyboard: {
    targetWidth: 0.72,
    frontGap: 0.05,
    surfaceGap: 0.004,
    visualBaseOffsetY: 0.15,
  },
  crtMouse: {
    targetWidth: 0.12,
    rightGap: 0.2,
    surfaceGap: 0.004,
  },
  deskProps: {
    booksWidth: 0.32,
    filesWidth: 0.84,
    booksToFilesGap: 0.1,
    filesWindowGap: 0.05,
    surfaceGap: 0.004,
  },
  screenBoot: {
    bootDelay: 150,
    bootDuration: 1800,
    flashIntensity: 1.45,
    scanlineSpeed: 1,
    flickerAmount: 0.12,
    noiseAmount: 0.022,
    rgbShiftAmount: 0.0014,
    screenGlow: 0.72,
  },
  dollyZoom: {
    duration: 1.45,
    // Move closer while widening the field of view so the background recedes.
    distanceMultiplier: 0.66,
    minimumFov: 18,
  },
  screenShutdownDuration: 700,
} as const;

// Keep the room dark; increase only the relevant layer when tuning the scene.
const defaultLightingConfig = {
  ambientColor: 0x071321,
  ambientIntensity: 0.24,
  warmWindowColor: 0xff7a3d,
  warmWindowIntensity: 1.45,
  warmWindowDistance: 12,
  warmWindowAngle: Math.PI / 3,
  warmWindowPenumbra: 0.68,
  warmLightPositionOffset: 0.6,
  warmLightTargetOffset: 0.45,
  warmFillIntensity: 0.08,
  coolFillColor: 0x0b3b66,
  coolFillIntensity: 0.14,
  coolAreaColor: 0x006a9a,
  coolAreaIntensity: 4.5,
  coolAreaWidth: 5.0,
  coolAreaHeight: 3.8,
  computerLeftColor: 0x19a9d8,
  computerLeftIntensity: 2.4,
  computerLeftDistance: 4.5,
  computerLeftAngle: Math.PI / 2.35,
  computerLeftPenumbra: 0.86,
  exposure: 1.15,
  shadowMapSize: 1024,
  shadowBias: -0.00015,
  shadowNormalBias: 0.025,
};
const lightingConfig = reactive({ ...defaultLightingConfig });
const ambientColorInput = ref("#071321");
const warmColorInput = ref("#ff7a3d");
const coolColorInput = ref("#0b3b66");
const coolAreaColorInput = ref("#006a9a");
const computerLeftColorInput = ref("#19a9d8");
const computerLeftPosition = reactive({ x: 0, y: 0, z: 0 });
const showLightingPanel = ref(true);

const container = ref<HTMLDivElement | null>(null);
const status = ref("加载场景中");
const error = ref("");
const loadingLabel = Array.from("正在加载场景");
const assetLoadingProgress = ref(0);
const isLoadingAssets = ref(true);
const assetLoadingManager = new THREE.LoadingManager();
assetLoadingManager.onStart = () => {
  isLoadingAssets.value = true;
};
assetLoadingManager.onProgress = (_url, loaded, total) => {
  assetLoadingProgress.value = total > 0 ? Math.round((loaded / total) * 100) : 0;
};
assetLoadingManager.onLoad = () => {
  assetLoadingProgress.value = 100;
  isLoadingAssets.value = false;
};
assetLoadingManager.onError = (url) => {
  console.error("Unable to load asset", url);
};

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let model: THREE.Group | null = null;
const auxiliaryModels = new Set<THREE.Group>();
let resizeObserver: ResizeObserver | null = null;
let frameId = 0;
const clock = new THREE.Clock();
const pointer = { x: 0, y: 0 };
const cameraSway = { x: 0, y: 0 };
let removePointerListener: (() => void) | null = null;
let fixedCameraPosition = new THREE.Vector3();
let fixedCameraTarget = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let cameraZoomed = false;
let zoomFromPosition = new THREE.Vector3();
let zoomFromTarget = new THREE.Vector3();
let zoomToPosition = new THREE.Vector3();
let zoomToTarget = new THREE.Vector3();
let zoomProgress = 0;
type DollyZoomState = "idle" | "running" | "complete";
let dollyZoomState: DollyZoomState = "idle";
let dollyZoomElapsed = 0;
const dollyFromPosition = new THREE.Vector3();
const dollyToPosition = new THREE.Vector3();
const dollyTarget = new THREE.Vector3();
let dollyFromFov = 0;
let dollyToFov = 0;
let focusedCrtRoot: THREE.Object3D | null = null;
type ScreenBootState =
  | "idle"
  | "cameraMoving"
  | "cameraArrived"
  | "bootDelay"
  | "bootFlicker"
  | "screenStable"
  | "screenShutdown";
let screenBootState: ScreenBootState = "idle";
let screenBootElapsed = 0;
let screenShutdownProgress = 1;
let crtScreenOverlay: THREE.Mesh | null = null;
let crtScreenMaterial: THREE.ShaderMaterial | null = null;
let screenContext: CanvasRenderingContext2D | null = null;
let screenTexture: THREE.CanvasTexture | null = null;
let screenSelection = 0;
let screenConfirmed = false;
let removeScreenKeyboard: (() => void) | null = null;
let pendingCrtRoot: THREE.Object3D | null = null;
let screenContentVisibility = 0;
let interactionGuide: InteractionGuide | null = null;
let interactionGuideTarget: THREE.Object3D | null = null;
let ambientLight: THREE.HemisphereLight | null = null;
let warmLight: THREE.DirectionalLight | null = null;
let warmInteriorFill: THREE.PointLight | null = null;
let coolLight: THREE.DirectionalLight | null = null;
let coolAreaLight: THREE.RectAreaLight | null = null;
let computerLeftLight: THREE.SpotLight | null = null;
let exteriorSunset: THREE.Group | null = null;
let wallStickyNotes: THREE.Group | null = null;

const monitorScreenVertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const monitorScreenFragmentShader = `
  uniform sampler2D uContentMap;
  uniform float uBootProgress;
  uniform float uElapsed;
  uniform float uFlashIntensity;
  uniform float uScanlineSpeed;
  uniform float uFlickerAmount;
  uniform float uNoiseAmount;
  uniform float uRgbShiftAmount;
  uniform float uScreenGlow;
  uniform float uContentVisibility;
  uniform float uShutdownProgress;
  varying vec2 vUv;

  float hash21(vec2 value) {
    value = fract(value * vec2(123.34, 456.21));
    value += dot(value, value + 45.32);
    return fract(value.x * value.y);
  }

  void main() {
    float progress = uBootProgress;
    if (uShutdownProgress >= 0.0) {
      float p = clamp(uShutdownProgress, 0.0, 1.0);
      float verticalOpen = smoothstep(0.42, 0.68, p);
      float verticalExtent = 0.012 + 0.5 * verticalOpen;
      float verticalMask = 1.0 - smoothstep(
        verticalExtent,
        verticalExtent + 0.012,
        abs(vUv.y - 0.5)
      );
      float horizontalOpen = smoothstep(0.16, 0.42, p);
      float horizontalExtent = 0.004 + 0.52 * horizontalOpen;
      float horizontalMask = 1.0 - smoothstep(
        horizontalExtent,
        horizontalExtent + 0.014,
        abs(vUv.x - 0.5)
      );
      float screenMask = verticalMask * horizontalMask;
      float shutdownLine = (1.0 - smoothstep(0.04, 0.14, p))
        * (1.0 - smoothstep(0.14, 0.23, p))
        * (1.0 - smoothstep(0.003, 0.011, abs(vUv.y - 0.5)))
        * (1.0 - smoothstep(0.004, 0.52, abs(vUv.x - 0.5)));
      float shutdownFlash = sin(clamp((p - 0.02) / 0.08, 0.0, 1.0) * 3.14159)
        * (1.0 - smoothstep(0.02, 0.1, p));
      vec3 content = texture2D(uContentMap, vUv).rgb
        * uContentVisibility * screenMask * smoothstep(0.12, 0.4, p);
      vec3 result = content * (0.25 + 0.75 * p)
        + vec3(0.025, 0.08, 0.09) * uScreenGlow * screenMask * p
        + vec3(0.58, 0.9, 0.96) * (shutdownLine * 1.15 + shutdownFlash * 0.4);
      gl_FragColor = vec4(max(result, vec3(0.0)), 1.0);
      return;
    }
    float flashEnvelope = smoothstep(0.0, 0.012, progress)
      * (1.0 - smoothstep(0.048, 0.075, progress));
    float flash = sin(clamp(progress / 0.075, 0.0, 1.0) * 3.14159)
      * flashEnvelope * uFlashIntensity;

    float lineProgress = smoothstep(0.055, 0.165, progress);
    float lineLifetime = step(0.055, progress)
      * (1.0 - smoothstep(0.16, 0.205, progress));
    float horizontalExtent = mix(0.004, 0.52, lineProgress);
    float horizontalLine = 1.0 - smoothstep(
      horizontalExtent,
      horizontalExtent + 0.014,
      abs(vUv.x - 0.5)
    );
    float verticalLine = 1.0 - smoothstep(0.003, 0.011, abs(vUv.y - 0.5));
    float line = horizontalLine * verticalLine * lineLifetime;

    float scanInput = clamp((progress - 0.165) * uScanlineSpeed / 0.225, 0.0, 1.0);
    float scanProgress = scanInput * scanInput * (3.0 - 2.0 * scanInput);
    float scanHalfHeight = 0.5 * scanProgress;
    float scanMask = 1.0 - smoothstep(
      scanHalfHeight,
      scanHalfHeight + 0.012,
      abs(vUv.y - 0.5)
    );
    scanMask *= step(0.165, progress);

    float unstableWindow = smoothstep(0.39, 0.42, progress)
      * (1.0 - smoothstep(0.55, 0.63, progress));
    float flicker = unstableWindow * uFlickerAmount * (
      0.55 * sin(uElapsed * 47.0)
      + 0.3 * sin(uElapsed * 83.0 + 1.7)
      + 0.15 * sin(uElapsed * 121.0 + 0.4)
    );
    float tear = unstableWindow * sin(uElapsed * 37.0) * 0.004;
    vec2 contentUv = vUv + vec2(tear, 0.0);

    float rgbShift = unstableWindow * uRgbShiftAmount;
    vec3 content = vec3(
      texture2D(uContentMap, contentUv + vec2(rgbShift, 0.0)).r,
      texture2D(uContentMap, contentUv).g,
      texture2D(uContentMap, contentUv - vec2(rgbShift, 0.0)).b
    );

    float contentBuild = smoothstep(0.33, 0.56, progress) * uContentVisibility;
    vec3 displayColor = content * contentBuild * scanMask;
    vec3 darkBlue = vec3(0.012, 0.042, 0.06) * scanMask;
    vec3 electricLine = vec3(0.58, 0.9, 0.96) * (line * 1.25 + flash);
    float noise = (hash21(floor(contentUv * vec2(520.0, 300.0)) + floor(uElapsed * 60.0)) - 0.5)
      * uNoiseAmount * (0.28 + unstableWindow);
    float scanlines = sin(vUv.y * 720.0 + uElapsed * 8.0) * 0.018;
    float visibleSignal = max(scanMask, max(line, flashEnvelope));
    vec3 result = max(displayColor + darkBlue + electricLine, vec3(0.0));
    result *= 1.0 + flicker + scanlines * visibleSignal;
    result += vec3(noise) * visibleSignal;
    result += vec3(0.025, 0.08, 0.09) * uScreenGlow * scanMask * contentBuild;
    gl_FragColor = vec4(max(result, vec3(0.0)), 1.0);
  }
`;

function positionComputerLeftLight(computer: THREE.Object3D) {
  if (!computerLeftLight) return;
  const bounds = new THREE.Box3().setFromObject(computer);
  const center = bounds.getCenter(new THREE.Vector3());
  // Reference: camera-left, in front of the computer. Aim at its left side only.
  computerLeftPosition.x = bounds.min.x - 0.6;
  computerLeftPosition.y = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.55;
  computerLeftPosition.z = bounds.max.z + 0.75;
  computerLeftLight.position.set(
    computerLeftPosition.x,
    computerLeftPosition.y,
    computerLeftPosition.z
  );
  computerLeftLight.target.position.set(
    bounds.min.x + 0.08,
    center.y,
    bounds.max.z - 0.08
  );
}

function hexToNumber(value: string) {
  return Number.parseInt(value.replace("#", ""), 16);
}

function applyLighting() {
  if (ambientLight) {
    ambientLight.color.setHex(hexToNumber(ambientColorInput.value));
    ambientLight.intensity = lightingConfig.ambientIntensity;
  }
  if (warmLight) {
    warmLight.color.setHex(hexToNumber(warmColorInput.value));
    warmLight.intensity = lightingConfig.warmWindowIntensity;
    warmLight.shadow.bias = lightingConfig.shadowBias;
    warmLight.shadow.normalBias = lightingConfig.shadowNormalBias;
  }
  if (warmInteriorFill) {
    warmInteriorFill.color.setHex(hexToNumber(warmColorInput.value));
    warmInteriorFill.intensity = lightingConfig.warmFillIntensity;
  }
  if (coolLight) {
    coolLight.color.setHex(hexToNumber(coolColorInput.value));
    coolLight.intensity = lightingConfig.coolFillIntensity;
  }
  if (coolAreaLight) {
    coolAreaLight.color.setHex(hexToNumber(coolAreaColorInput.value));
    coolAreaLight.intensity = lightingConfig.coolAreaIntensity;
    coolAreaLight.width = lightingConfig.coolAreaWidth;
    coolAreaLight.height = lightingConfig.coolAreaHeight;
  }
  if (computerLeftLight) {
    computerLeftLight.color.setHex(hexToNumber(computerLeftColorInput.value));
    computerLeftLight.intensity = lightingConfig.computerLeftIntensity;
    computerLeftLight.distance = lightingConfig.computerLeftDistance;
    computerLeftLight.angle = lightingConfig.computerLeftAngle;
    computerLeftLight.penumbra = lightingConfig.computerLeftPenumbra;
    computerLeftLight.position.set(
      computerLeftPosition.x,
      computerLeftPosition.y,
      computerLeftPosition.z
    );
  }
  if (renderer) renderer.toneMappingExposure = lightingConfig.exposure;
}

function createSunsetBackdrop(windowBounds: THREE.Box3, target: THREE.Scene) {
  const width = Math.max(windowBounds.max.x - windowBounds.min.x, 1);
  const height = Math.max(windowBounds.max.y - windowBounds.min.y, 1);
  const center = windowBounds.getCenter(new THREE.Vector3());
  const group = new THREE.Group();
  group.name = "ExteriorSunset";

  // A small canvas gradient keeps the exterior atmospheric without lighting the room.
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return group;
  const gradient = context.createRadialGradient(285, 245, 8, 256, 256, 390);
  gradient.addColorStop(0, "#d9572d");
  gradient.addColorStop(0.32, "#7b251d");
  gradient.addColorStop(0.75, "#240d14");
  gradient.addColorStop(1, "#08070c");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.04, height * 1.04),
    new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
      depthWrite: false,
    })
  );
  backdrop.name = "ExteriorSunsetBackdrop";
  backdrop.position.set(center.x, center.y, windowBounds.min.z - 0.18);
  group.add(backdrop);

  const sunCanvas = document.createElement("canvas");
  sunCanvas.width = 256;
  sunCanvas.height = 256;
  const sunContext = sunCanvas.getContext("2d");
  if (!sunContext) return group;
  const sunGradient = sunContext.createRadialGradient(
    128,
    128,
    4,
    128,
    128,
    122
  );
  sunGradient.addColorStop(0, "rgba(255, 230, 165, 0.82)");
  sunGradient.addColorStop(0.22, "rgba(255, 154, 69, 0.52)");
  sunGradient.addColorStop(0.62, "rgba(224, 70, 31, 0.18)");
  sunGradient.addColorStop(1, "rgba(120, 22, 17, 0)");
  sunContext.fillStyle = sunGradient;
  sunContext.fillRect(0, 0, 256, 256);
  const sunTexture = new THREE.CanvasTexture(sunCanvas);
  sunTexture.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.Mesh(
    new THREE.PlaneGeometry(
      Math.min(width, height) * 0.44,
      Math.min(width, height) * 0.44
    ),
    new THREE.MeshBasicMaterial({
      map: sunTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.62,
    })
  );
  sun.name = "SunDisc";
  sun.position.set(
    center.x + width * 0.12,
    center.y - height * 0.12,
    windowBounds.min.z - 0.32
  );
  group.add(sun);
  target.add(group);
  exteriorSunset = group;
  return group;
}

function createWallStickyNotes(room: THREE.Group, target: THREE.Scene) {
  const window =
    room.getObjectByName("Blind_Window_Assembly") ??
    room.getObjectByName("Window_Reveal_Bottom");
  if (!window) return;
  const windowBounds = new THREE.Box3().setFromObject(window);
  const roomBounds = new THREE.Box3().setFromObject(room);
  const center = windowBounds.getCenter(new THREE.Vector3());
  const wallZ = windowBounds.max.z + 0.035;
  const group = new THREE.Group();
  group.name = "WallStickyNotes";

  const notes = [
    {
      x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.78,
      y: center.y - 0.62,
      w: 0.26,
      h: 0.23,
      color: 0xd9c86b,
      angle: -0.05,
    },
    // {
    //   x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.58,
    //   y: center.y - 0.82,
    //   w: 0.22,
    //   h: 0.2,
    //   color: 0x7d9ca1,
    //   angle: 0.04,
    // },
    // {
    //   x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.4,
    //   y: center.y - 0.58,
    //   w: 0.24,
    //   h: 0.22,
    //   color: 0xb88b72,
    //   angle: -0.03,
    // },
    {
      x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.7,
      y: center.y - 1.02,
      w: 0.2,
      h: 0.18,
      color: 0x9aa66f,
      angle: 0.06,
    },
    {
      x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.82,
      y: center.y - 1.08,
      w: 0.23,
      h: 0.2,
      color: 0x78a9c4,
      angle: -0.04,
    },
    {
      x: center.x - windowBounds.getSize(new THREE.Vector3()).x * 0.64,
      y: center.y - 0.34,
      w: 0.21,
      h: 0.19,
      color: 0xd8e2e2,
      angle: 0.05,
    },
  ];
  for (const note of notes) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(note.w, note.h),
      new THREE.MeshStandardMaterial({
        color: note.color,
        roughness: 0.9,
        metalness: 0,
        side: THREE.DoubleSide,
      })
    );
    mesh.name = "WallStickyNote";
    mesh.position.set(note.x, note.y, wallZ);
    mesh.rotation.z = note.angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const posterLoader = new THREE.TextureLoader(assetLoadingManager);
  posterLoader.load(
    "/models/image.png",
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.58, 0.78),
        new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.88,
          metalness: 0,
          side: THREE.DoubleSide,
        })
      );
      poster.name = "WallPoster";
      poster.position.set(
        center.x - windowBounds.getSize(new THREE.Vector3()).x * 1.02,
        center.y - 0.33,
        wallZ + 0.002
      );
      poster.rotation.z = THREE.MathUtils.degToRad(-2);
      poster.castShadow = true;
      poster.receiveShadow = true;
      group.add(poster);
    },
    undefined,
    (cause) => console.error("Unable to load wall poster", cause)
  );
  target.add(group);
  wallStickyNotes = group;
}

function resetLighting() {
  Object.assign(lightingConfig, defaultLightingConfig);
  ambientColorInput.value = "#071321";
  warmColorInput.value = "#ff7a3d";
  coolColorInput.value = "#0b3b66";
  coolAreaColorInput.value = "#006a9a";
  computerLeftColorInput.value = "#19a9d8";
  applyLighting();
}

function getMaterials(value: THREE.Material | THREE.Material[]) {
  return Array.isArray(value) ? value : [value];
}

function disposeMaterial(material: THREE.Material) {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}

function disposeModel(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    getMaterials(mesh.material).forEach(disposeMaterial);
  });
}

function getBlenderCamera(gltf: GLTF) {
  let source: THREE.PerspectiveCamera | null = null;
  gltf.scene.traverse((object) => {
    if (
      object.name === "Camera_Main_Reference" &&
      object instanceof THREE.PerspectiveCamera
    )
      source = object;
  });
  return (
    source ??
    gltf.cameras.find(
      (item): item is THREE.PerspectiveCamera =>
        item instanceof THREE.PerspectiveCamera
    ) ??
    null
  );
}

function createRuntimeCamera(gltf: GLTF) {
  // Use the authored fixed composition for the final shot. The GLB camera is
  // retained as an asset but is not used because its framing differs from the
  // reference composition.
  const fallback = sceneConfig.fallbackCamera;
  const runtime = new THREE.PerspectiveCamera(
    fallback.fov,
    1,
    fallback.near,
    fallback.far
  );
  runtime.name = "Camera_Fixed_Reference";
  runtime.position.copy(fallback.position);
  runtime.lookAt(fallback.target);
  return runtime;
}

function addRuntimeLighting(target: THREE.Scene, room: THREE.Group) {
  RectAreaLightUniformsLib.init();
  const ambient = new THREE.HemisphereLight(
    lightingConfig.ambientColor,
    0x010203,
    lightingConfig.ambientIntensity
  );
  ambient.name = "Light_Ambient_Cool";
  ambientLight = ambient;

  const window =
    room.getObjectByName("Blind_Window_Assembly") ??
    room.getObjectByName("Window_Reveal_Bottom");
  const windowBounds = window
    ? new THREE.Box3().setFromObject(window)
    : new THREE.Box3(
        new THREE.Vector3(-2, 2, -6),
        new THREE.Vector3(2, 5, -5.5)
      );
  const roomBounds = new THREE.Box3().setFromObject(room);
  const windowCenter = windowBounds.getCenter(new THREE.Vector3());
  const windowWidth = windowBounds.max.x - windowBounds.min.x;
  const windowHeight = windowBounds.max.y - windowBounds.min.y;
  const computer = room.getObjectByName("CRT_Computer_Main");

  const leftCoolArea = new THREE.RectAreaLight(
    lightingConfig.coolAreaColor,
    lightingConfig.coolAreaIntensity,
    lightingConfig.coolAreaWidth,
    lightingConfig.coolAreaHeight
  );
  leftCoolArea.name = "LeftCoolAreaLight";
  leftCoolArea.position.set(
    roomBounds.min.x - windowWidth * 0.45,
    windowCenter.y + 0.05,
    windowCenter.z + 1.5
  );
  leftCoolArea.lookAt(
    roomBounds.min.x + windowWidth * 0.8,
    windowCenter.y,
    roomBounds.getCenter(new THREE.Vector3()).z + 1.2
  );
  coolAreaLight = leftCoolArea;

  createSunsetBackdrop(windowBounds, target);
  createWallStickyNotes(room, target);

  const warm = new THREE.DirectionalLight(
    lightingConfig.warmWindowColor,
    lightingConfig.warmWindowIntensity
  );
  warm.name = "Light_Window_Outside_Warm";
  warmLight = warm;
  // A distant directional source behaves like sunlight, producing parallel rays.
  warm.position.set(
    windowCenter.x - windowWidth * 0.55,
    windowCenter.y + windowHeight * 0.8,
    windowBounds.min.z - 4.5
  );
  warm.target.name = "Target_Window_Interior_Warm";
  warm.target.position.set(
    windowCenter.x,
    Math.max(roomBounds.min.y + 0.5, windowCenter.y - windowHeight * 0.42),
    windowBounds.max.z + 4.5
  );
  warm.castShadow = true;
  warm.shadow.mapSize.set(
    lightingConfig.shadowMapSize,
    lightingConfig.shadowMapSize
  );
  warm.shadow.bias = lightingConfig.shadowBias;
  warm.shadow.normalBias = lightingConfig.shadowNormalBias;
  warm.shadow.camera.left = -windowWidth * 1.8;
  warm.shadow.camera.right = windowWidth * 1.8;
  warm.shadow.camera.top = windowHeight * 2.2;
  warm.shadow.camera.bottom = -windowHeight * 2.2;
  warm.shadow.camera.near = 0.1;
  warm.shadow.camera.far = 15;

  const warmFill = new THREE.PointLight(
    lightingConfig.warmWindowColor,
    lightingConfig.warmFillIntensity,
    7,
    2
  );
  warmFill.name = "WarmInteriorFill";
  warmFill.position.set(
    windowCenter.x,
    windowCenter.y - windowHeight * 0.15,
    windowBounds.max.z + 0.65
  );
  warmInteriorFill = warmFill;
  console.info("Outside warm window light configured", {
    bounds: {
      min: windowBounds.min.toArray(),
      max: windowBounds.max.toArray(),
    },
    position: warm.position.toArray(),
    target: warm.target.position.toArray(),
    intensity: warm.intensity,
    type: "directional-sun",
    shadowMapSize: lightingConfig.shadowMapSize,
  });

  const cool = new THREE.DirectionalLight(
    lightingConfig.coolFillColor,
    lightingConfig.coolFillIntensity
  );
  cool.name = "Light_Cool_Fill";
  coolLight = cool;
  cool.position.set(
    roomBounds.getCenter(new THREE.Vector3()).x,
    roomBounds.max.y + 2.0,
    windowBounds.max.z + 4.5
  );
  cool.target.position.set(
    roomBounds.getCenter(new THREE.Vector3()).x,
    roomBounds.min.y + 2.2,
    roomBounds.getCenter(new THREE.Vector3()).z
  );
  const computerBounds = computer
    ? new THREE.Box3().setFromObject(computer)
    : new THREE.Box3(
        new THREE.Vector3(-0.5, roomBounds.min.y, 0),
        new THREE.Vector3(0.5, roomBounds.min.y + 1.5, 1)
      );
  const computerCenter = computerBounds.getCenter(new THREE.Vector3());
  const computerLeft = new THREE.SpotLight(
    lightingConfig.computerLeftColor,
    lightingConfig.computerLeftIntensity,
    lightingConfig.computerLeftDistance,
    lightingConfig.computerLeftAngle,
    lightingConfig.computerLeftPenumbra,
    2
  );
  computerLeft.name = "Light_Computer_Left_Cool";
  computerLeft.position.set(
    computerBounds.min.x - 0.6,
    computerBounds.min.y + (computerBounds.max.y - computerBounds.min.y) * 0.55,
    computerBounds.max.z + 0.75
  );
  computerLeft.target.position.set(
    computerBounds.min.x + 0.08,
    computerCenter.y,
    computerBounds.max.z - 0.08
  );
  computerLeft.castShadow = false;
  computerLeftLight = computerLeft;
  target.add(
    ambient,
    warm,
    warm.target,
    warmFill,
    leftCoolArea,
    cool,
    cool.target,
    computerLeft,
    computerLeft.target
  );
  applyLighting();
}

function prepareModel(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (/(blind|slat|louver|shade)/i.test(object.name)) {
      for (const material of getMaterials(mesh.material)) {
        if ("color" in material) {
          (material as THREE.MeshStandardMaterial).color.set(0x3a1511);
        }
        if ("roughness" in material) {
          (material as THREE.MeshStandardMaterial).roughness = 0.78;
        }
        if ("metalness" in material) {
          (material as THREE.MeshStandardMaterial).metalness = 0;
        }
        if ("emissive" in material) {
          (material as THREE.MeshStandardMaterial).emissive.set(0x120403);
          (material as THREE.MeshStandardMaterial).emissiveIntensity = 0.08;
        }
      }
    }
  });
}

function loadCrtKeyboard(
  loader: GLTFLoader,
  desk: THREE.Object3D,
  crt: THREE.Group
) {
  loader.load(
    CRT_KEYBOARD_URL,
    (gltf) => {
      if (!scene) return;
      const keyboard = gltf.scene;
      keyboard.name = "CRT_Keyboard_Main";
      keyboard.rotation.set(0, 0, 0);
      prepareModel(keyboard);

      const sourceBounds = new THREE.Box3().setFromObject(keyboard);
      const sourceSize = sourceBounds.getSize(new THREE.Vector3());
      if (!sourceSize.x) {
        console.error(
          "Keyboard placement skipped: model has no measurable width."
        );
        return;
      }
      const scale = sceneConfig.crtKeyboard.targetWidth / sourceSize.x;
      keyboard.scale.setScalar(scale);
      keyboard.updateMatrixWorld(true);

      const keyboardBounds = new THREE.Box3().setFromObject(keyboard);
      const deskBounds = new THREE.Box3().setFromObject(desk);
      const crtBounds = new THREE.Box3().setFromObject(crt);
      keyboard.position.set(
        (crtBounds.min.x + crtBounds.max.x) / 2 -
          (keyboardBounds.min.x + keyboardBounds.max.x) / 2,
        deskBounds.max.y +
          sceneConfig.crtKeyboard.surfaceGap -
          keyboardBounds.min.y -
          sceneConfig.crtKeyboard.visualBaseOffsetY,
        crtBounds.max.z +
          sceneConfig.crtKeyboard.frontGap -
          keyboardBounds.min.z
      );
      scene.add(keyboard);
      keyboard.updateMatrixWorld(true);
      auxiliaryModels.add(keyboard);
      console.info("CRT keyboard loaded and placed in front of main unit", {
        position: keyboard.position.toArray(),
        scale,
      });
      loadCrtMouse(createConfiguredGLTFLoader(), desk, keyboard);
    },
    undefined,
    (cause) => console.error("Unable to load CRT keyboard GLB", cause)
  );
}

function loadCrtMouse(
  loader: GLTFLoader,
  desk: THREE.Object3D,
  keyboard: THREE.Object3D
) {
  loader.load(
    CRT_MOUSE_URL,
    (gltf) => {
      if (!scene) return;
      const mouse = gltf.scene;
      mouse.name = "CRT_Mouse_Main";
      prepareModel(mouse);

      const sourceBounds = new THREE.Box3().setFromObject(mouse);
      const sourceSize = sourceBounds.getSize(new THREE.Vector3());
      if (!sourceSize.x) {
        console.error(
          "Mouse placement skipped: model has no measurable width."
        );
        return;
      }

      // The source asset is upright; lay it flat with its top facing upward.
      mouse.rotation.x = -Math.PI / 2;
      const rotatedBounds = new THREE.Box3().setFromObject(mouse);
      const rotatedSize = rotatedBounds.getSize(new THREE.Vector3());
      const scale = sceneConfig.crtMouse.targetWidth / rotatedSize.x;
      mouse.scale.setScalar(scale);
      mouse.updateMatrixWorld(true);

      const mouseBounds = new THREE.Box3().setFromObject(mouse);
      const keyboardBounds = new THREE.Box3().setFromObject(keyboard);
      const deskBounds = new THREE.Box3().setFromObject(desk);
      const keyboardCenterZ = (keyboardBounds.min.z + keyboardBounds.max.z) / 2;
      mouse.position.set(
        keyboardBounds.max.x +
          sceneConfig.crtMouse.rightGap -
          mouseBounds.min.x,
        deskBounds.max.y + sceneConfig.crtMouse.surfaceGap - mouseBounds.min.y,
        keyboardCenterZ - (mouseBounds.min.z + mouseBounds.max.z) / 2
      );
      mouse.updateMatrixWorld(true);
      scene.add(mouse);
      auxiliaryModels.add(mouse);
      console.info("CRT mouse loaded and placed to the right of keyboard", {
        position: mouse.position.toArray(),
        scale,
        rightGap: sceneConfig.crtMouse.rightGap,
      });
    },
    undefined,
    (cause) => console.error("Unable to load CRT mouse GLB", cause)
  );
}

function loadCrtMainUnit(loader: GLTFLoader, room: THREE.Group) {
  loader.load(
    CRT_MAIN_UNIT_URL,
    (gltf) => {
      const desk = room.getObjectByName("Desk_Surface_Main");
      if (!desk || !scene) {
        console.error(
          "CRT placement skipped: Desk_Surface_Main was not found in the room GLB."
        );
        return;
      }
      const crt = gltf.scene;
      crt.name = "CRT_Computer_Main";
      prepareModel(crt);

      const sourceBounds = new THREE.Box3().setFromObject(crt);
      const sourceSize = sourceBounds.getSize(new THREE.Vector3());
      if (!sourceSize.x) {
        console.error("CRT placement skipped: model has no measurable width.");
        return;
      }
      const scale = sceneConfig.crtComputer.targetWidth / sourceSize.x;
      crt.scale.setScalar(scale);
      crt.updateMatrixWorld(true);

      const crtBounds = new THREE.Box3().setFromObject(crt);
      const deskBounds = new THREE.Box3().setFromObject(desk);
      const targetX = deskBounds.min.x + sceneConfig.crtComputer.leftInset;
      const targetMinZ = deskBounds.min.z + sceneConfig.crtComputer.backInset;
      crt.position.set(
        targetX - (crtBounds.min.x + crtBounds.max.x) / 2,
        deskBounds.max.y + sceneConfig.crtComputer.surfaceGap - crtBounds.min.y,
        targetMinZ - crtBounds.min.z
      );
      scene.add(crt);
      auxiliaryModels.add(crt);
      positionComputerLeftLight(crt);
      if (!camera) return;
      interactionGuideTarget = crt;
      interactionGuide = new InteractionGuide({
        scene,
        camera,
        container: container.value!,
        target: crt,
        onEnter: () => enterExperience(crt),
      });
      interactionGuide.show();
      console.info("CRT main unit loaded and placed on desk", {
        position: crt.position.toArray(),
        scale,
      });
      loadCrtKeyboard(createConfiguredGLTFLoader(), desk, crt);
      loadDeskProps(createConfiguredGLTFLoader(), desk, crt, room);
    },
    undefined,
    (cause) => console.error("Unable to load CRT main-unit GLB", cause)
  );
}

function enterExperience(crtRoot: THREE.Object3D) {
  if (!camera || !scene || !renderer || screenBootState !== "idle") return;
  const crtBounds = new THREE.Box3().setFromObject(crtRoot);
  const focus = crtBounds.getCenter(new THREE.Vector3());
  zoomFromPosition.copy(camera.position);
  zoomFromTarget.copy(fixedCameraTarget);
  zoomToPosition.set(focus.x, focus.y, focus.z + 2.05);
  zoomToTarget.copy(focus);
  zoomProgress = 0;
  cameraZoomed = true;
  pendingCrtRoot = crtRoot;
  screenBootState = "cameraMoving";
  interactionGuide?.hide();
}

function loadDeskProps(
  loader: GLTFLoader,
  desk: THREE.Object3D,
  crt: THREE.Object3D,
  room: THREE.Group
) {
  const window = room.getObjectByName("Blind_Window_Assembly");
  if (!window || !scene) {
    console.error(
      "Desk props placement skipped: Blind_Window_Assembly was not found."
    );
    return;
  }

  const deskBounds = new THREE.Box3().setFromObject(desk);
  const crtBounds = new THREE.Box3().setFromObject(crt);
  const windowBounds = new THREE.Box3().setFromObject(window);

  const loadProp = (
    url: string,
    name: string,
    targetWidth: number,
    x: number,
    backGap: number,
    onPlaced?: (prop: THREE.Group, bounds: THREE.Box3) => void
  ) => {
    loader.load(
      url,
      (gltf) => {
        if (!scene) return;
        const prop = gltf.scene;
        prop.name = name;
        prepareModel(prop);
        const sourceBounds = new THREE.Box3().setFromObject(prop);
        const sourceSize = sourceBounds.getSize(new THREE.Vector3());
        if (!sourceSize.x) {
          console.error(
            `${name} placement skipped: model has no measurable width.`
          );
          return;
        }
        prop.scale.setScalar(targetWidth / sourceSize.x);
        prop.updateMatrixWorld(true);
        const propBounds = new THREE.Box3().setFromObject(prop);
        prop.position.set(
          x - propBounds.min.x,
          deskBounds.max.y +
            sceneConfig.deskProps.surfaceGap -
            propBounds.min.y,
          windowBounds.max.z + backGap - propBounds.min.z
        );
        prop.updateMatrixWorld(true);
        scene.add(prop);
        auxiliaryModels.add(prop);
        onPlaced?.(prop, new THREE.Box3().setFromObject(prop));
        console.info(`${name} loaded and placed`, {
          position: prop.position.toArray(),
        });
      },
      undefined,
      (cause) => console.error(`Unable to load ${name} GLB`, cause)
    );
  };

  loadProp(
    BOOKS_URL,
    "Desk_Books_Main",
    sceneConfig.deskProps.booksWidth,
    crtBounds.max.x,
    0,
    (_books, booksBounds) => {
      loadProp(
        FILES_URL,
        "Desk_Files_Main",
        sceneConfig.deskProps.filesWidth,
        booksBounds.max.x + sceneConfig.deskProps.booksToFilesGap,
        sceneConfig.deskProps.filesWindowGap,
        (_files, filesBounds) =>
          loadBookAndGlass(createConfiguredGLTFLoader(), desk, filesBounds)
      );
    }
  );

  loadDeskObject(
    createConfiguredGLTFLoader(),
    FLOWER_URL,
    "Desk_Flower_WindowRight",
    0.28,
    desk,
    (flower, bounds) => {
      flower.position.set(
        windowBounds.max.x - bounds.max.x,
        deskBounds.max.y - bounds.min.y,
        windowBounds.max.z - bounds.min.z
      );
    }
  );
  loadDeskObject(
    createConfiguredGLTFLoader(),
    MODEL_PROP_URL,
    "Desk_Model_LeftOfComputer",
    0.35,
    desk,
    (prop, bounds) => {
      prop.position.set(
        crtBounds.min.x - 0.3 - bounds.max.x,
        deskBounds.max.y + sceneConfig.deskProps.surfaceGap - bounds.min.y,
        (crtBounds.min.z + crtBounds.max.z) / 2 -
          (bounds.min.z + bounds.max.z) / 2
      );
      prop.updateMatrixWorld(true);
      const modelBounds = new THREE.Box3().setFromObject(prop);
      loadDeskObject(
        createConfiguredGLTFLoader(),
        CUP_URL,
        "Desk_Cup_FrontOfModel",
        0.16,
        desk,
        (cup, cupBounds, currentDeskBounds) => {
          cup.position.set(
            (modelBounds.min.x + modelBounds.max.x) / 2 -
              (cupBounds.min.x + cupBounds.max.x) / 2 -
              0.1,
            currentDeskBounds.max.y +
              sceneConfig.deskProps.surfaceGap -
              cupBounds.min.y,
            modelBounds.max.z + 0.4 - cupBounds.min.z
          );
          cup.updateMatrixWorld(true);
          const placedCupBounds = new THREE.Box3().setFromObject(cup);
          loadDeskObject(
            createConfiguredGLTFLoader(),
            EXTRA_MODEL_URL,
            "Desk_ExtraModel_RightOfCup",
            0.28 * (2 / 3),
            desk,
            (extraModel, extraBounds, currentDeskBounds) => {
              extraModel.rotation.y = -THREE.MathUtils.degToRad(45);
              extraModel.position.set(
                placedCupBounds.max.x + 0.3 - extraBounds.min.x,
                currentDeskBounds.max.y +
                  sceneConfig.deskProps.surfaceGap -
                  extraBounds.min.y,
                (placedCupBounds.min.z + placedCupBounds.max.z) / 2 -
                  (extraBounds.min.z + extraBounds.max.z) / 2
              );
            }
          );
        }
      );
    }
  );
}

function loadDeskObject(
  loader: GLTFLoader,
  url: string,
  name: string,
  targetWidth: number,
  desk: THREE.Object3D,
  place: (
    object: THREE.Group,
    bounds: THREE.Box3,
    deskBounds: THREE.Box3
  ) => void
) {
  loader.load(
    url,
    (gltf) => {
      if (!scene) return;
      const object = gltf.scene;
      object.name = name;
      prepareModel(object);
      const sourceBounds = new THREE.Box3().setFromObject(object);
      const sourceSize = sourceBounds.getSize(new THREE.Vector3());
      if (!sourceSize.x) return;
      object.scale.setScalar(targetWidth / sourceSize.x);
      object.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(object);
      const deskBounds = new THREE.Box3().setFromObject(desk);
      place(object, bounds, deskBounds);
      object.updateMatrixWorld(true);
      scene.add(object);
      auxiliaryModels.add(object);
      console.info(`${name} loaded and placed`, {
        position: object.position.toArray(),
      });
    },
    undefined,
    (cause) => console.error(`Unable to load ${name} GLB`, cause)
  );
}

function loadBookAndGlass(
  loader: GLTFLoader,
  desk: THREE.Object3D,
  filesBounds: THREE.Box3
) {
  if (!scene) return;
  const deskBounds = new THREE.Box3().setFromObject(desk);
  loader.load(
    BOOK_URL,
    (gltf) => {
      if (!scene) return;
      const book = gltf.scene;
      book.name = "Desk_Book_FrontOfFiles";
      prepareModel(book);
      const sourceBounds = new THREE.Box3().setFromObject(book);
      const sourceSize = sourceBounds.getSize(new THREE.Vector3());
      if (!sourceSize.x) return;
      book.scale.setScalar(0.56 / sourceSize.x);
      book.updateMatrixWorld(true);
      const bookBounds = new THREE.Box3().setFromObject(book);
      const filesCenterX = (filesBounds.min.x + filesBounds.max.x) / 2;
      book.position.set(
        filesCenterX - (bookBounds.min.x + bookBounds.max.x) / 2,
        deskBounds.max.y + sceneConfig.deskProps.surfaceGap - bookBounds.min.y,
        filesBounds.max.z + 0.1 - bookBounds.min.z
      );
      book.updateMatrixWorld(true);
      scene.add(book);
      auxiliaryModels.add(book);
      const placedBookBounds = new THREE.Box3().setFromObject(book);
      console.info("Desk book loaded in front of files", {
        position: book.position.toArray(),
      });

      loader.load(
        GLASS_URL,
        (glassGltf) => {
          if (!scene) return;
          const glass = glassGltf.scene;
          glass.name = "Desk_Glass_OnBook";
          glass.rotation.y = THREE.MathUtils.degToRad(120);
          prepareModel(glass);
          const glassSourceBounds = new THREE.Box3().setFromObject(glass);
          const glassSourceSize = glassSourceBounds.getSize(
            new THREE.Vector3()
          );
          if (!glassSourceSize.x) return;
          glass.scale.setScalar(0.32 / glassSourceSize.x);
          glass.updateMatrixWorld(true);
          const glassBounds = new THREE.Box3().setFromObject(glass);
          const bookCenterX =
            (placedBookBounds.min.x + placedBookBounds.max.x) / 2;
          const bookCenterZ =
            (placedBookBounds.min.z + placedBookBounds.max.z) / 2;
          glass.position.set(
            bookCenterX - (glassBounds.min.x + glassBounds.max.x) / 2,
            placedBookBounds.max.y - glassBounds.min.y,
            bookCenterZ - (glassBounds.min.z + glassBounds.max.z) / 2
          );
          glass.updateMatrixWorld(true);
          scene.add(glass);
          auxiliaryModels.add(glass);
          console.info("Glass loaded on top of desk book", {
            position: glass.position.toArray(),
          });
        },
        undefined,
        (cause) => console.error("Unable to load glass GLB", cause)
      );
    },
    undefined,
    (cause) => console.error("Unable to load book GLB", cause)
  );
}

function resize() {
  if (!container.value || !renderer || !camera) return;
  const { width, height } = container.value.getBoundingClientRect();
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  interactionGuide?.resize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function render() {
  if (!renderer || !scene || !camera) return;
  const delta = Math.min(clock.getDelta(), 0.1);
  const swayEase = 1 - Math.exp(-delta * 7);
  cameraSway.x += (pointer.x - cameraSway.x) * swayEase;
  cameraSway.y += (pointer.y - cameraSway.y) * swayEase;
  // Keep the current camera pose during focus/return and Dolly Zoom. Reset to
  // the wide-shot pose only after the return interpolation has completed.
  if (dollyZoomState === "idle" && zoomProgress === 0 && !cameraZoomed) {
    camera.position.set(
      fixedCameraPosition.x - cameraSway.x * 0.15,
      fixedCameraPosition.y + cameraSway.y * 0.13,
      fixedCameraPosition.z
    );
    camera.lookAt(
      fixedCameraTarget.x - cameraSway.x * 0.15,
      fixedCameraTarget.y + cameraSway.y * 0.18,
      fixedCameraTarget.z
    );
  }
  let zoomTransitioning = false;
  if (zoomProgress < 1 && cameraZoomed) {
    zoomProgress = Math.min(1, zoomProgress + delta * 1.8);
    zoomTransitioning = true;
  } else if (!cameraZoomed && zoomProgress > 0) {
    zoomProgress = Math.max(0, zoomProgress - delta * 1.8);
    zoomTransitioning = true;
  }
  // The focus move and Dolly Zoom both write the camera pose. Once Dolly Zoom
  // takes over, never re-apply the original focus pose for a single frame.
  if ((zoomTransitioning || cameraZoomed) && dollyZoomState === "idle") {
    const eased = zoomProgress * zoomProgress * (3 - 2 * zoomProgress);
    camera.position.lerpVectors(zoomFromPosition, zoomToPosition, eased);
    camera.lookAt(zoomFromTarget.clone().lerp(zoomToTarget, eased));
  }
  if (screenBootState === "cameraMoving" && zoomProgress >= 1 && pendingCrtRoot)
    handleCameraArrived(pendingCrtRoot);
  updateScreenBoot(delta);
  if (screenBootState === "screenStable")
    updateMonitorBootUniforms(1, clock.elapsedTime);
  updateDollyZoom(delta);
  renderer.render(scene, camera);
  interactionGuide?.update();
  interactionGuide?.render();
  frameId = requestAnimationFrame(render);
}

function startDollyZoom() {
  if (!camera || dollyZoomState !== "idle") return;
  const subject =
    scene?.getObjectByName("CRT_Computer_Main") ?? focusedCrtRoot;
  if (!subject) return;

  const subjectBounds = new THREE.Box3().setFromObject(subject);
  subjectBounds.getCenter(dollyTarget);
  dollyFromPosition.copy(camera.position);
  const startDistance = dollyFromPosition.distanceTo(dollyTarget);
  if (!startDistance) return;
  const endDistance =
    startDistance * sceneConfig.dollyZoom.distanceMultiplier;
  dollyToPosition
    .copy(dollyFromPosition)
    .sub(dollyTarget)
    .normalize()
    .multiplyScalar(endDistance)
    .add(dollyTarget);
  dollyFromFov = camera.fov;
  dollyToFov = Math.max(
    sceneConfig.dollyZoom.minimumFov,
    THREE.MathUtils.radToDeg(
      2 *
        Math.atan(
          Math.tan(THREE.MathUtils.degToRad(dollyFromFov) / 2) *
            (startDistance / endDistance)
        )
    )
  );
  dollyZoomElapsed = 0;
  dollyZoomState = "running";
}

function updateDollyZoom(delta: number) {
  if (!camera || dollyZoomState === "idle") return;
  if (dollyZoomState === "complete") {
    camera.position.copy(dollyToPosition);
    camera.lookAt(dollyTarget);
    camera.fov = dollyToFov;
    camera.updateProjectionMatrix();
    return;
  }
  dollyZoomElapsed = Math.min(
    sceneConfig.dollyZoom.duration,
    dollyZoomElapsed + delta
  );
  const progress = dollyZoomElapsed / sceneConfig.dollyZoom.duration;
  const eased = progress * progress * (3 - 2 * progress);
  camera.position.lerpVectors(dollyFromPosition, dollyToPosition, eased);
  camera.lookAt(dollyTarget);
  camera.fov = THREE.MathUtils.lerp(dollyFromFov, dollyToFov, eased);
  camera.updateProjectionMatrix();
  if (progress >= 1) dollyZoomState = "complete";
}

function drawBootScreen() {
  if (!screenContext || !screenTexture) return;
  const ctx = screenContext;
  ctx.fillStyle = "#05090b";
  ctx.fillRect(0, 0, 640, 360);
  if (screenContentVisibility <= 0) {
    screenTexture.needsUpdate = true;
    return;
  }
  ctx.globalAlpha = screenContentVisibility;
  ctx.fillStyle = "#29a7e5";
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#d2f7ff";
  ctx.font = "18px monospace";
  const bootText = "RETRO SYSTEM // BOOT SEQUENCE";
  const statusText = "MEMORY CHECK ........ OK";
  const linkText = "DISPLAY LINK ........ READY";
  const resumeText = "RESUME LINK ........ READY";
  const visible = Math.floor(
    (bootText.length + statusText.length + linkText.length + resumeText.length) *
      screenContentVisibility
  );
  ctx.fillText(bootText.slice(0, Math.min(visible, bootText.length)), 34, 42);
  ctx.fillStyle = "#b9efff";
  ctx.font = "14px monospace";
  const statusStart = bootText.length;
  ctx.fillText(
    statusText.slice(
      0,
      Math.max(0, Math.min(visible - statusStart, statusText.length))
    ),
    34,
    76
  );
  const linkStart = statusStart + statusText.length;
  ctx.fillText(
    linkText.slice(
      0,
      Math.max(0, Math.min(visible - linkStart, linkText.length))
    ),
    34,
    98
  );
  const resumeStart = linkStart + linkText.length;
  ctx.fillText(
    resumeText.slice(
      0,
      Math.max(0, Math.min(visible - resumeStart, resumeText.length))
    ),
    34,
    120
  );
  if (visible < resumeStart + resumeText.length) {
    ctx.globalAlpha = 1;
    screenTexture.needsUpdate = true;
    return;
  }
  const options = ["打开个人简历", "返回房间"];
  options.forEach((label, index) => {
    const y = 178 + index * 28;
    ctx.fillStyle = !screenConfirmed && screenSelection === index
      ? "#ffffff"
      : "#b9efff";
    ctx.font = "14px monospace";
    ctx.fillText(
      `${!screenConfirmed && screenSelection === index ? ">" : " "} ${label}`,
      34,
      y
    );
  });
  if (screenConfirmed) {
    ctx.fillStyle = "#ffb45a";
    ctx.font = "16px monospace";
    ctx.fillText(
      screenSelection === 0 ? "OPENING RESUME..." : "RETURNING...",
      34,
      318
    );
  }
  ctx.fillStyle = "#b9efff";
  ctx.font = "12px monospace";
  ctx.textAlign = "right";
  ctx.fillText("↵确认  ↑↓移动  Esc关机", 606, 338);
  ctx.textAlign = "left";
  ctx.globalAlpha = 1;
  screenTexture.needsUpdate = true;
}

function updateScreenBoot(delta: number) {
  if (screenBootState === "screenShutdown") {
    screenShutdownProgress = Math.max(
      0,
      screenShutdownProgress -
        (delta * 1000) / sceneConfig.screenShutdownDuration
    );
    screenContentVisibility = THREE.MathUtils.smoothstep(
      screenShutdownProgress, 0, 1
    );
    updateMonitorBootUniforms(1, screenBootElapsed / 1000, screenShutdownProgress);
    if (screenShutdownProgress <= 0) finishScreenShutdown();
    return;
  }
  if (screenBootState === "bootDelay") {
    screenBootElapsed += delta * 1000;
    updateMonitorBootUniforms(0, 0);
    if (screenBootElapsed >= sceneConfig.screenBoot.bootDelay) {
      screenBootState = "bootFlicker";
      screenBootElapsed = 0;
    }
    return;
  }
  if (screenBootState !== "bootFlicker") return;

  screenBootElapsed += delta * 1000;
  const progress = THREE.MathUtils.clamp(
    screenBootElapsed / sceneConfig.screenBoot.bootDuration,
    0,
    1
  );
  const nextVisibility = THREE.MathUtils.smoothstep(
    (progress - 0.38) / 0.28,
    0,
    1
  );
  if (nextVisibility !== screenContentVisibility) {
    screenContentVisibility = nextVisibility;
    drawBootScreen();
  }
  updateMonitorBootUniforms(progress, screenBootElapsed / 1000);

  if (progress >= 1) {
    screenBootState = "screenStable";
    screenContentVisibility = 1;
    drawBootScreen();
    updateMonitorBootUniforms(1, sceneConfig.screenBoot.bootDuration / 1000);
    startDollyZoom();
  }
}

function updateMonitorBootUniforms(
  progress: number,
  elapsed: number,
  shutdownProgress: number = -1
) {
  if (!crtScreenMaterial) return;
  const uniforms = crtScreenMaterial.uniforms;
  uniforms.uBootProgress.value = progress;
  uniforms.uElapsed.value = elapsed;
  uniforms.uContentVisibility.value = screenContentVisibility;
  uniforms.uShutdownProgress.value = shutdownProgress;
}

function handleCameraArrived(crtRoot: THREE.Object3D) {
  if (screenBootState !== "cameraMoving") return;
  screenBootState = "cameraArrived";
  pendingCrtRoot = null;
  focusedCrtRoot = crtRoot;
  startMonitorBoot(crtRoot);
}

function startMonitorBoot(crtRoot: THREE.Object3D) {
  if (screenBootState !== "cameraArrived" || crtScreenOverlay) return;
  createCrtScreenOverlay(crtRoot);
  screenBootElapsed = 0;
  screenContentVisibility = 0;
  screenBootState = "bootDelay";
  updateMonitorBootUniforms(0, 0);
}

function startScreenShutdown() {
  if (!crtScreenOverlay) return;
  if (
    screenBootState === "screenShutdown" ||
    screenBootState === "cameraMoving" ||
    screenBootState === "bootDelay" ||
    screenBootState === "idle"
  ) return;
  screenBootState = "screenShutdown";
  screenShutdownProgress = 1;
  screenBootElapsed = 0;
  updateMonitorBootUniforms(1, 0, screenShutdownProgress);
}

function finishScreenShutdown() {
  if (!crtScreenOverlay) return;
  scene?.remove(crtScreenOverlay);
  crtScreenOverlay.geometry.dispose();
  crtScreenMaterial?.dispose();
  screenTexture?.dispose();
  removeScreenKeyboard?.();
  removeScreenKeyboard = null;
  crtScreenOverlay = null;
  crtScreenMaterial = null;
  screenTexture = null;
  screenContext = null;
  screenContentVisibility = 0;
  screenShutdownProgress = 1;
  screenBootState = "idle";
}

function returnToWideScene() {
  if (!camera || !cameraZoomed || screenBootState === "cameraMoving") return;
  zoomFromPosition.copy(camera.position);
  zoomFromTarget.copy(zoomToTarget);
  zoomToPosition.copy(fixedCameraPosition);
  zoomToTarget.copy(fixedCameraTarget);
  zoomProgress = 1;
  cameraZoomed = false;
  dollyZoomState = "idle";
}

function createCrtScreenOverlay(crtRoot: THREE.Object3D) {
  if (crtScreenOverlay) return;
  const bounds = new THREE.Box3().setFromObject(crtRoot);
  const size = bounds.getSize(new THREE.Vector3());
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  screenContext = canvas.getContext("2d");
  screenTexture = new THREE.CanvasTexture(canvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  // The curved screen geometry already inverts V to face the camera correctly.
  // Disable CanvasTexture's default flip to keep the rendered text upright.
  screenTexture.flipY = false;
  const screenWidth = size.x * 0.63;
  const screenHeight = size.x * 0.46;
  const screenDepth = screenWidth * 0.012;
  const segmentsX = 36;
  const segmentsY = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= segmentsY; y += 1) {
    const v = y / segmentsY;
    const localY = (v - 0.5) * screenHeight;
    for (let x = 0; x <= segmentsX; x += 1) {
      const u = x / segmentsX;
      const localX = (u - 0.5) * screenWidth;
      const normalizedX = localX / (screenWidth * 0.5);
      const normalizedY = localY / (screenHeight * 0.5);
      // A CRT face is nearly flat at the center, with a subtle roll-off toward
      // all four edges. This avoids the detached, cylindrical look of a
      // horizontal-only bulge.
      const curveX = THREE.MathUtils.smoothstep(
        Math.max(0, 1 - normalizedX * normalizedX),
        0,
        1
      );
      const curveY = THREE.MathUtils.smoothstep(
        Math.max(0, 1 - normalizedY * normalizedY),
        0,
        1
      );
      const bulge = screenDepth * curveX * curveY;
      positions.push(localX, localY, bulge);
      uvs.push(u, 1 - v);
    }
  }
  for (let y = 0; y < segmentsY; y += 1) {
    for (let x = 0; x < segmentsX; x += 1) {
      const a = y * (segmentsX + 1) + x;
      const b = a + 1;
      const c = a + segmentsX + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const screenGeometry = new THREE.BufferGeometry();
  screenGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  screenGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  screenGeometry.setIndex(indices);
  screenGeometry.computeVertexNormals();
  const screenMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uContentMap: { value: screenTexture },
      uBootProgress: { value: 0 },
      uElapsed: { value: 0 },
      uFlashIntensity: { value: sceneConfig.screenBoot.flashIntensity },
      uScanlineSpeed: { value: sceneConfig.screenBoot.scanlineSpeed },
      uFlickerAmount: { value: sceneConfig.screenBoot.flickerAmount },
      uNoiseAmount: { value: sceneConfig.screenBoot.noiseAmount },
      uRgbShiftAmount: { value: sceneConfig.screenBoot.rgbShiftAmount },
      uScreenGlow: { value: sceneConfig.screenBoot.screenGlow },
      uContentVisibility: { value: 0 },
      uShutdownProgress: { value: -1 },
    },
    vertexShader: monitorScreenVertexShader,
    fragmentShader: monitorScreenFragmentShader,
    toneMapped: false,
  });
  const screen = new THREE.Mesh(screenGeometry, screenMaterial);
  screen.name = "CRT_Screen_BootOverlay";
  screen.position.set(
    bounds.getCenter(new THREE.Vector3()).x * 0.92,
    bounds.min.y + size.y * 0.69,
    bounds.max.z + 0.012
  );
  screen.renderOrder = 10;
  crtScreenOverlay = screen;
  crtScreenMaterial = screenMaterial;
  scene?.add(screen);
  screenContentVisibility = 0;
  drawBootScreen();
  const onKeyDown = (event: KeyboardEvent) => {
    if (!crtScreenOverlay || !cameraZoomed) return;
    if (event.code === "ArrowUp" || event.code === "ArrowDown") {
      event.preventDefault();
      screenSelection = screenSelection === 0 ? 1 : 0;
      screenConfirmed = false;
      drawBootScreen();
    } else if (event.code === "Enter") {
      event.preventDefault();
      screenConfirmed = true;
      drawBootScreen();
      if (screenSelection === 0) {
        window.location.href = "https://resume.cuppulse.com";
      } else {
        startScreenShutdown();
      }
    } else if (event.code === "Escape") {
      event.preventDefault();
      startScreenShutdown();
    }
  };
  window.addEventListener("keydown", onKeyDown);
  removeScreenKeyboard = () => window.removeEventListener("keydown", onKeyDown);
}

onMounted(() => {
  if (!container.value) return;
  const onPointerMove = (event: PointerEvent) => {
    const rect = container.value?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    pointer.x = THREE.MathUtils.clamp(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -1,
      1
    );
    pointer.y = THREE.MathUtils.clamp(
      ((event.clientY - rect.top) / rect.height) * 2 - 1,
      -1,
      1
    );
    if (camera && renderer && interactionGuideTarget) {
      pointerNdc.set(pointer.x, -pointer.y);
      raycaster.setFromCamera(pointerNdc, camera);
      renderer.domElement.style.cursor = raycaster.intersectObject(
        interactionGuideTarget,
        true
      ).length
        ? "pointer"
        : "default";
    }
  };
  const resetPointer = () => {
    pointer.x = 0;
    pointer.y = 0;
    if (renderer) renderer.domElement.style.cursor = "default";
  };
  container.value.addEventListener("pointermove", onPointerMove);
  container.value.addEventListener("pointerleave", resetPointer);
  const onSceneClick = (event: MouseEvent) => {
    if (!camera || !scene || !renderer || event.target !== renderer.domElement)
      return;
    // One camera approach owns the display boot lifecycle. Subsequent clicks
    // intentionally reuse the current state rather than restarting either.
    if (screenBootState !== "idle") return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    const hit = hits.find((item) => {
      let current: THREE.Object3D | null = item.object;
      while (current && current !== scene) {
        if (/CRT|Computer|Screen|Monitor/i.test(current.name)) return true;
        current = current.parent;
      }
      return false;
    });
    if (!hit) return;
    let crtRoot: THREE.Object3D | null = hit.object;
    while (
      crtRoot &&
      crtRoot !== scene &&
      !/CRT|Computer|Screen|Monitor/i.test(crtRoot.name)
    ) {
      crtRoot = crtRoot.parent;
    }
    if (!crtRoot || crtRoot === scene) return;
    enterExperience(crtRoot);
  };
  container.value.addEventListener("click", onSceneClick);
  removePointerListener = () => {
    container.value?.removeEventListener("pointermove", onPointerMove);
    container.value?.removeEventListener("pointerleave", resetPointer);
    container.value?.removeEventListener("click", onSceneClick);
  };
  scene = new THREE.Scene();
  scene.background = new THREE.Color(sceneConfig.background);
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = lightingConfig.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.value.appendChild(renderer.domElement);

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container.value);
  resize();

  const startedAt = performance.now();
  createConfiguredGLTFLoader().load(
    MODEL_URL,
    (gltf) => {
      if (!scene || !renderer) return;
      model = gltf.scene;
      model.name = "RoomModel";
      prepareModel(model);
      scene.add(model);
      gltf.scene.traverse((object) => {
        if (!(object instanceof THREE.Light)) return;
        object.visible = false;
        object.intensity = 0;
      });
      addRuntimeLighting(scene, model);
      camera = createRuntimeCamera(gltf);
      fixedCameraPosition.copy(camera.position);
      fixedCameraTarget.copy(sceneConfig.fallbackCamera.target);
      const glbLights: string[] = [];
      gltf.scene.traverse((object) => {
        if (object instanceof THREE.Light)
          glbLights.push(object.name || object.type);
      });
      loadCrtMainUnit(createConfiguredGLTFLoader(), model);
      resize();
      console.info("Room GLB loaded", {
        elapsedMs: Math.round(performance.now() - startedAt),
        cameras: gltf.cameras.map((item) => item.name),
        lights: glbLights,
        animations: gltf.animations.map((item) => item.name),
        objects: model.children.map((item) => item.name),
      });
      status.value = "";
      render();
    },
    (event) => {
      if (event.total > 0)
        status.value = `加载场景中 ${Math.round(
          (event.loaded / event.total) * 100
        )}%`;
    },
    (cause) => {
      console.error("Unable to load room GLB", cause);
      error.value = "场景加载失败，请确认模型文件存在。";
      status.value = "";
    }
  );
});

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId);
  resizeObserver?.disconnect();
  removePointerListener?.();
  removePointerListener = null;
  interactionGuide?.dispose();
  interactionGuide = null;
  interactionGuideTarget = null;
  removeScreenKeyboard?.();
  removeScreenKeyboard = null;
  if (crtScreenOverlay) {
    scene?.remove(crtScreenOverlay);
    crtScreenOverlay.geometry.dispose();
    (crtScreenOverlay.material as THREE.Material).dispose();
  }
  screenTexture?.dispose();
  crtScreenOverlay = null;
  crtScreenMaterial = null;
  screenTexture = null;
  screenContext = null;
  pendingCrtRoot = null;
  focusedCrtRoot = null;
  screenBootState = "idle";
  dollyZoomState = "idle";
  dollyZoomElapsed = 0;
  if (model) disposeModel(model);
  if (exteriorSunset) disposeModel(exteriorSunset);
  exteriorSunset = null;
  if (wallStickyNotes) disposeModel(wallStickyNotes);
  wallStickyNotes = null;
  auxiliaryModels.forEach(disposeModel);
  auxiliaryModels.clear();
  renderer?.renderLists.dispose();
  renderer?.dispose();
  renderer?.domElement.remove();
  model = null;
  renderer = null;
  scene = null;
  camera = null;
});
</script>

<template>
  <main
    ref="container"
    class="room-scene"
    :class="{ 'is-loading': isLoadingAssets }"
    aria-label="3D 房间场景"
  >
    <div v-if="isLoadingAssets" class="asset-loading" role="status" aria-live="polite">
      <p class="asset-loading-label">
        <span class="asset-loading-wave" aria-label="正在加载场景">
          <span
            v-for="(character, index) in loadingLabel"
            :key="`${character}-${index}`"
            class="asset-loading-character"
            :style="{ animationDelay: `${index * 90}ms` }"
            aria-hidden="true"
          >{{ character }}</span>
        </span>
        <span class="asset-loading-percent">{{ assetLoadingProgress }}%</span>
      </p>
      <div class="asset-loading-track" aria-hidden="true">
        <div class="asset-loading-fill" :style="{ width: `${assetLoadingProgress}%` }"></div>
      </div>
    </div>
    <p v-if="status && !isLoadingAssets" class="scene-status" role="status">{{ status }}</p>
    <p v-if="error" class="scene-error" role="alert">{{ error }}</p>
  </main>
</template>

<style scoped>
.room-scene {
  position: relative;
  width: 100%;
  min-height: 100vh;
  overflow: hidden;
  background: #030609;
}
.room-scene :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  opacity: 1;
  transition: opacity 180ms ease-out;
}
.room-scene.is-loading :deep(canvas) {
  opacity: 0;
}
.lighting-toggle,
.lighting-panel {
  position: absolute;
  z-index: 3;
  font-family: inherit;
}
.lighting-toggle {
  top: 16px;
  right: 16px;
  border: 1px solid rgba(148, 190, 220, 0.4);
  border-radius: 4px;
  padding: 8px 10px;
  color: #e4f1fb;
  background: rgba(7, 19, 33, 0.9);
  cursor: pointer;
}
.lighting-panel {
  top: 56px;
  right: 16px;
  width: 270px;
  max-height: calc(100vh - 72px);
  overflow-y: auto;
  padding: 14px;
  border: 1px solid rgba(148, 190, 220, 0.28);
  border-radius: 6px;
  color: #dceaf4;
  background: rgba(3, 9, 16, 0.92);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(8px);
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.panel-heading h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.reset-button {
  border: 0;
  color: #9fc8e4;
  background: transparent;
  cursor: pointer;
}
.lighting-panel label {
  display: block;
  margin: 11px 0;
  font-size: 12px;
}
.lighting-panel output {
  float: right;
  color: #91b7d0;
  font-variant-numeric: tabular-nums;
}
.lighting-panel input[type="range"] {
  display: block;
  width: 100%;
  margin-top: 7px;
  accent-color: #db5c2d;
}
.position-fields {
  margin: 12px 0;
  padding: 8px;
  border: 1px solid rgba(148, 190, 220, 0.22);
}
.position-fields legend {
  padding: 0 4px;
  color: #9fc8e4;
  font-size: 11px;
}
.position-fields label {
  display: grid;
  grid-template-columns: 18px 1fr;
  align-items: center;
  gap: 6px;
  margin: 6px 0;
}
.position-fields input[type="number"] {
  width: 100%;
  padding: 4px 5px;
  border: 1px solid #385466;
  border-radius: 3px;
  color: #dceaf4;
  background: #071321;
}
.color-row {
  display: flex !important;
  align-items: center;
  justify-content: space-between;
}
.color-row input[type="color"] {
  width: 34px;
  height: 22px;
  padding: 0;
  border: 1px solid #537083;
  background: transparent;
}
@media (max-width: 640px) {
  .lighting-panel {
    top: auto;
    right: 10px;
    bottom: 10px;
    left: 10px;
    width: auto;
    max-height: 46vh;
  }
  .lighting-toggle {
    top: 10px;
    right: 10px;
  }
}
.scene-status,
.scene-error {
  position: absolute;
  z-index: 1;
  top: 50%;
  left: 50%;
  margin: 0;
  transform: translate(-50%, -50%);
  font-size: 14px;
  letter-spacing: 0.08em;
}
.asset-loading {
  position: absolute;
  z-index: 4;
  top: 50%;
  left: 50%;
  width: min(320px, calc(100% - 40px));
  transform: translate(-50%, -50%);
  color: #dceaf4;
  font-family: inherit;
  pointer-events: none;
}
.asset-loading-label {
  margin: 0 0 10px;
  font-size: 13px;
  letter-spacing: 0.04em;
  text-align: center;
}
.asset-loading-wave {
  display: inline-flex;
  align-items: baseline;
  min-width: 7em;
  justify-content: flex-end;
}
.asset-loading-character {
  display: inline-block;
  animation: loading-wave 900ms ease-in-out infinite;
  transform-origin: 50% 100%;
  will-change: transform, color;
}
.asset-loading-percent {
  display: inline-block;
  width: 3.5em;
  margin-left: 0.35em;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
@keyframes loading-wave {
  0%,
  100% {
    color: #dceaf4;
    transform: translateY(0) scaleY(1);
  }
  38% {
    color: #8bdcff;
    transform: translateY(-5px) scaleY(1.08);
  }
  62% {
    color: #29a7e5;
    transform: translateY(1px) scaleY(0.96);
  }
}
@media (prefers-reduced-motion: reduce) {
  .asset-loading-character {
    animation: none;
  }
}
.asset-loading-track {
  height: 4px;
  overflow: hidden;
  border-radius: 2px;
  background: rgba(148, 190, 220, 0.2);
}
.asset-loading-fill {
  height: 100%;
  border-radius: inherit;
  background: #29a7e5;
  transition: width 160ms ease-out;
}
.scene-status {
  color: #b6c5d3;
}
.scene-error {
  color: #f2b2a5;
}
</style>
