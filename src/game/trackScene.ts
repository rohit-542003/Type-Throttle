import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CarConfig,
  PlayerPublicState,
  TRACK_INFO,
  TrackId,
} from '../shared/types';
import { CarRig, buildCar } from './carBuilder';

export type SceneMode = 'home' | 'garage' | 'race';

export interface ProjectedRivalLabel {
  id: string;
  name: string;
  isBot: boolean;
  x: number;
  y: number;
  distanceDelta: number;
  wpm: number;
  placement: number;
  shielded: boolean;
  slowed: boolean;
  visible: boolean;
}

export interface LiveSceneState {
  mode: SceneMode;
  track: TrackId;
  distanceMode: number;
  playerCar: CarConfig;
  playerLane: number;
  playerDistance: number;
  playerSpeedKmh: number;
  playerRpm: number;
  playerNitro: boolean;
  playerShield: boolean;
  playerOverdrive: boolean;
  playerEmpFlash: number; // 0..1 trigger timestamp
  playerSlowed: boolean;
  shiftKick: number; // timestamp ms
  rivals: PlayerPublicState[];
  isCountdownOrRacing: boolean;
}

const WORLD_SCALE = 2.6; // world units per race meter
const ROAD_WIDTH = 17.5;
const LANE_OFFSETS = [-5.8, -1.95, 1.95, 5.8];

// Pre-allocated scratch math objects (zero GC in loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

// Smooth deterministic highway curve function in world Z (moving toward -Z)
function getRoadX(worldZ: number): number {
  const s = -worldZ * 0.0028;
  return Math.sin(s * 1.1) * 26 + Math.sin(s * 0.48 + 1.2) * 34;
}

function getRoadY(worldZ: number): number {
  const s = -worldZ * 0.0032;
  return Math.sin(s * 0.72) * 3.8 + Math.cos(s * 0.35 + 0.5) * 2.2;
}

function getRoadTangentAngle(worldZ: number): number {
  const dz = -2.0;
  const dx = getRoadX(worldZ + dz) - getRoadX(worldZ);
  return Math.atan2(dx, -dz); // angle relative to -Z forward axis
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createAsphaltTexture(baseHex: string, maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base road tone
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks across 4 lanes
  const laneCenters = [w * 0.16, w * 0.39, w * 0.61, w * 0.84];
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (const cx of laneCenters) {
    ctx.fillRect(cx - 18, 0, 10, h);
    ctx.fillRect(cx + 8, 0, 10, h);
  }

  // Crisp edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.fillRect(14, 0, 7, h);
  ctx.fillRect(w - 21, 0, 7, h);

  // Dashed lane dividers
  ctx.fillStyle = 'rgba(241, 245, 249, 0.68)';
  const dividers = [w * 0.275, w * 0.5, w * 0.725];
  for (let d = 0; d < dividers.length; d++) {
    const dx = dividers[d];
    if (d === 1) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.82)'; // amber center line
    } else {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.6)';
    }
    for (let y = 0; y < h; y += 128) {
      ctx.fillRect(dx - 3, y + 18, 6, 68);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createCurbTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#D92B2B' : '#F1F5F9';
    ctx.fillRect(0, y, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createSkyDomeTexture(topHex: string, bottomHex: string, isNight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, bottomHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  if (isNight) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 120; i++) {
      const sx = Math.random() * 512;
      const sy = Math.random() * 125;
      const sr = Math.random() * 1.4 + 0.4;
      ctx.fillRect(sx, sy, sr, sr);
    }
  } else {
    // Soft sun halo on horizon
    const sunGrad = ctx.createRadialGradient(256, 136, 8, 256, 136, 95);
    sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.92)');
    sunGrad.addColorStop(0.25, 'rgba(255, 214, 150, 0.45)');
    sunGrad.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 512, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBannerTexture(text: string, accentHex: string, checkered = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0F141D';
  ctx.fillRect(0, 0, 512, 128);

  if (checkered) {
    const sq = 24;
    for (let y = 0; y < 128; y += sq) {
      for (let x = 0; x < 96; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#F8FAFC' : '#111827';
        ctx.fillRect(x, y, sq, sq);
        ctx.fillRect(512 - 96 + x, y, sq, sq);
      }
    }
  } else {
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 512, 10);
    ctx.fillRect(0, 118, 512, 10);
  }

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 48px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RivalInstance {
  rig: CarRig;
  carHash: string;
  smoothedZ: number;
  smoothedX: number;
}

export class TrackSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private destroyed = false;
  private lastTime = performance.now();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyMesh: THREE.Mesh;
  private envGroup: THREE.Group;
  private archGroup: THREE.Group;
  private trackDisposables: Array<{ dispose: () => void }> = [];

  private playerRig: CarRig;
  private playerCarHash = '';
  private rivals = new Map<string, RivalInstance>();

  private currentTrack: TrackId | null = null;
  private currentDistMode = 0;
  private homeCruiseZ = 0;
  private garageOrbitAngle = Math.PI * 0.78;
  private garagePitch = 0.24;
  private garageDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private empAnimStart = 0;
  private lastSeenEmpFlash = 0;
  private speedLineGroup: THREE.Group;
  private speedLineMeshes: THREE.Mesh[] = [];

  private getState: () => LiveSceneState;
  private onRivalLabels: (labels: ProjectedRivalLabel[]) => void;
  private labelTick = 0;

  private onPointerDown = (e: PointerEvent) => {
    if (this.getState().mode !== 'garage') return;
    this.garageDragging = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.garageDragging) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.garageOrbitAngle -= dx * 0.008;
    this.garagePitch = THREE.MathUtils.clamp(this.garagePitch + dy * 0.004, 0.08, 0.55);
  };
  private onPointerUp = () => {
    this.garageDragging = false;
  };
  private onResize = () => {
    if (this.destroyed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };
  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.stopLoop();
  };
  private onContextRestored = () => {
    this.startLoop();
  };

  constructor(
    container: HTMLElement,
    getState: () => LiveSceneState,
    onRivalLabels: (labels: ProjectedRivalLabel[]) => void
  ) {
    this.container = container;
    this.getState = getState;
    this.onRivalLabels = onRivalLabels;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      60,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      1400
    );

    // Procedural studio environment map for crisp metallic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(900, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Three-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight('#8EC5FC', '#5C4432', 1.0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#FFE4C4', 2.2);
    this.keyLight.position.set(28, 42, 22);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 140;
    const sd = 28;
    this.keyLight.shadow.camera.left = -sd;
    this.keyLight.shadow.camera.right = sd;
    this.keyLight.shadow.camera.top = sd;
    this.keyLight.shadow.camera.bottom = -sd;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Subtle rim light to sculpt rear silhouette
    const rimLight = new THREE.DirectionalLight('#93C5FD', 0.65);
    rimLight.position.set(-20, 12, -30);
    this.scene.add(rimLight);

    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.archGroup = new THREE.Group();
    this.scene.add(this.archGroup);

    // Speed lines attached to camera space
    this.speedLineGroup = new THREE.Group();
    const lineGeo = new THREE.BoxGeometry(0.055, 0.055, 6.5);
    const lineMat = new THREE.MeshBasicMaterial({
      color: '#F8FAFC',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(lineGeo, lineMat);
      const side = i % 2 === 0 ? -1 : 1;
      mesh.position.set(
        side * (4.2 + Math.random() * 5.2),
        (Math.random() - 0.3) * 5.0,
        -12 - Math.random() * 28
      );
      this.speedLineGroup.add(mesh);
      this.speedLineMeshes.push(mesh);
    }
    this.speedLineGroup.visible = false;
    this.camera.add(this.speedLineGroup);
    this.scene.add(this.camera);

    const init = getState();
    this.playerRig = buildCar(init.playerCar, !this.isSoftwareGl);
    this.playerCarHash = JSON.stringify(init.playerCar);
    this.scene.add(this.playerRig.root);

    this.rebuildTrack(init.track, init.distanceMode);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.startLoop();
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  private rebuildTrack(trackId: TrackId, distanceMode: number) {
    this.currentTrack = trackId;
    this.currentDistMode = distanceMode;

    for (const d of this.trackDisposables) d.dispose();
    this.trackDisposables = [];
    this.clearGroup(this.envGroup);
    this.clearGroup(this.archGroup);

    const info = TRACK_INFO[trackId];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Update lighting & fog
    this.scene.background = new THREE.Color(info.fogColor);
    this.scene.fog = new THREE.FogExp2(info.fogColor, info.fogDensity);
    this.keyLight.color.set(info.sunColor);
    this.keyLight.intensity = info.sunIntensity;
    this.hemiLight.color.set(info.hemiSky);
    this.hemiLight.groundColor.set(info.hemiGround);
    this.hemiLight.intensity = info.hemiIntensity;

    const skyTex = createSkyDomeTexture(info.skyTop, info.skyBottom, trackId === 'night');
    const skyMat = this.skyMesh.material as THREE.MeshBasicMaterial;
    if (skyMat.map) skyMat.map.dispose();
    skyMat.map = skyTex;
    skyMat.needsUpdate = true;
    this.trackDisposables.push(skyTex);

    // Build continuous curved ribbon road geometry from z = +180 to -2200
    const zStart = 180;
    const zEnd = -2300;
    const step = 10;
    const segCount = Math.floor((zStart - zEnd) / step);

    const roadPositions: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const curbPositions: number[] = [];
    const curbUvs: number[] = [];
    const curbIndices: number[] = [];

    const groundPositions: number[] = [];
    const groundIndices: number[] = [];

    const halfW = ROAD_WIDTH / 2;
    const curbW = 0.85;
    const groundW = 240;

    for (let i = 0; i <= segCount; i++) {
      const z = zStart - i * step;
      const cx = getRoadX(z);
      const cy = getRoadY(z);
      const ang = getRoadTangentAngle(z);
      const rightX = Math.cos(ang);
      const rightZ = -Math.sin(ang);
      const vCoord = i * (step / 26);

      // Road vertices
      roadPositions.push(
        cx - rightX * halfW, cy, z - rightZ * halfW,
        cx + rightX * halfW, cy, z + rightZ * halfW
      );
      roadUvs.push(0, vCoord, 1, vCoord);

      // Left & right curbs
      curbPositions.push(
        cx - rightX * (halfW + curbW), cy + 0.04, z - rightZ * (halfW + curbW),
        cx - rightX * halfW, cy + 0.04, z - rightZ * halfW,
        cx + rightX * halfW, cy + 0.04, z + rightZ * halfW,
        cx + rightX * (halfW + curbW), cy + 0.04, z + rightZ * (halfW + curbW)
      );
      const curbV = i * (step / 12);
      curbUvs.push(0, curbV, 1, curbV, 0, curbV, 1, curbV);

      // Extended natural ground skirt so nothing ever floats in a void
      groundPositions.push(
        cx - rightX * groundW, cy - 1.2, z - rightZ * groundW,
        cx - rightX * (halfW + curbW), cy - 0.14, z - rightZ * (halfW + curbW),
        cx + rightX * (halfW + curbW), cy - 0.14, z + rightZ * (halfW + curbW),
        cx + rightX * groundW, cy - 1.2, z + rightZ * groundW
      );

      if (i < segCount) {
        const r = i * 2;
        roadIndices.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);

        const c = i * 4;
        curbIndices.push(
          c, c + 1, c + 4, c + 1, c + 5, c + 4,
          c + 2, c + 3, c + 6, c + 3, c + 7, c + 6
        );
        groundIndices.push(
          c, c + 1, c + 4, c + 1, c + 5, c + 4,
          c + 2, c + 3, c + 6, c + 3, c + 7, c + 6
        );
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();

    const asphaltTex = createAsphaltTexture(info.asphaltBase, maxAniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: trackId === 'night' ? 0.56 : 0.78,
      metalness: trackId === 'night' ? 0.22 : 0.06,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.envGroup.add(roadMesh);

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    const curbTex = createCurbTexture(maxAniso);
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.72,
      metalness: 0.05,
    });
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    this.envGroup.add(curbMesh);

    const groundGeo = new THREE.BufferGeometry();
    groundGeo.setAttribute('position', new THREE.Float32BufferAttribute(groundPositions, 3));
    groundGeo.setIndex(groundIndices);
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      color: info.terrainColor,
      roughness: 0.94,
      metalness: 0.02,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = true;
    this.envGroup.add(groundMesh);

    this.trackDisposables.push(roadGeo, roadMat, asphaltTex, curbGeo, curbMat, curbTex, groundGeo, groundMat);

    // Coastal ocean shimmer on left side
    if (trackId === 'coastal') {
      const seaGeo = new THREE.PlaneGeometry(600, 3200);
      seaGeo.rotateX(-Math.PI / 2);
      const seaMat = new THREE.MeshStandardMaterial({
        color: '#1C5B82',
        roughness: 0.24,
        metalness: 0.65,
      });
      const sea = new THREE.Mesh(seaGeo, seaMat);
      sea.position.set(-345, -7.5, -1000);
      this.envGroup.add(sea);
      this.trackDisposables.push(seaGeo, seaMat);
    }

    // Instanced guardrail posts
    const postCount = 240;
    const postGeo = new THREE.BoxGeometry(0.24, 0.95, 0.24);
    const postMat = new THREE.MeshStandardMaterial({
      color: trackId === 'night' ? '#475569' : '#CBD5E1',
      roughness: 0.45,
      metalness: 0.55,
    });
    const posts = new THREE.InstancedMesh(postGeo, postMat, postCount * 2);
    let pIdx = 0;
    for (let i = 0; i < postCount; i++) {
      const z = zStart - i * 10;
      const cx = getRoadX(z);
      const cy = getRoadY(z);
      const ang = getRoadTangentAngle(z);
      const rightX = Math.cos(ang);
      const rightZ = -Math.sin(ang);
      for (const side of [-1, 1]) {
        const dist = halfW + 1.15;
        _dummy.position.set(cx + side * rightX * dist, cy + 0.45, z + side * rightZ * dist);
        _dummy.rotation.set(0, ang, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        posts.setMatrixAt(pIdx++, _dummy.matrix);
      }
    }
    posts.computeBoundingSphere();
    this.envGroup.add(posts);
    this.trackDisposables.push(postGeo, postMat);

    // Instanced roadside scenery tailored per track
    if (trackId === 'night') {
      // Highway streetlamps + glowing amber heads
      const poleCount = 86;
      const poleGeo = new THREE.BoxGeometry(0.28, 8.8, 0.28);
      const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.4 });
      const lampGeo = new THREE.BoxGeometry(2.6, 0.22, 0.45);
      const lampMat = new THREE.MeshBasicMaterial({ color: '#FFD280' });
      const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount * 2);
      const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleCount * 2);
      let lIdx = 0;
      for (let i = 0; i < poleCount; i++) {
        const z = zStart - i * 28;
        const cx = getRoadX(z);
        const cy = getRoadY(z);
        const ang = getRoadTangentAngle(z);
        const rx = Math.cos(ang);
        const rz = -Math.sin(ang);
        for (const side of [-1, 1]) {
          const px = cx + side * rx * (halfW + 3.0);
          const pz = z + side * rz * (halfW + 3.0);
          _dummy.position.set(px, cy + 4.4, pz);
          _dummy.rotation.set(0, ang, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          poles.setMatrixAt(lIdx, _dummy.matrix);

          _dummy.position.set(px - side * rx * 1.15, cy + 8.7, pz - side * rz * 1.15);
          _dummy.updateMatrix();
          lamps.setMatrixAt(lIdx, _dummy.matrix);
          lIdx++;
        }
      }
      poles.computeBoundingSphere();
      lamps.computeBoundingSphere();
      this.envGroup.add(poles, lamps);

      // Skyline towers far off both sides
      const bGeo = new THREE.BoxGeometry(16, 1, 16);
      const bMat = new THREE.MeshStandardMaterial({
        color: '#1E293B',
        roughness: 0.5,
        metalness: 0.45,
        emissive: '#0B1628',
        emissiveIntensity: 0.6,
      });
      const bCount = 90;
      const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
      for (let i = 0; i < bCount; i++) {
        const z = 80 - i * 26 - Math.random() * 14;
        const cx = getRoadX(z);
        const cy = getRoadY(z);
        const side = i % 2 === 0 ? -1 : 1;
        const offset = 36 + Math.random() * 88;
        const h = 28 + Math.random() * 82;
        _dummy.position.set(cx + side * offset, cy + h * 0.5 - 2, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.8 + Math.random() * 1.4, h, 0.8 + Math.random() * 1.4);
        _dummy.updateMatrix();
        buildings.setMatrixAt(i, _dummy.matrix);
      }
      buildings.computeBoundingSphere();
      this.envGroup.add(buildings);
      this.trackDisposables.push(poleGeo, poleMat, lampGeo, lampMat, bGeo, bMat);
    } else {
      // Instanced trees (pines for alpine, palm-like trunks + canopies for coastal)
      const treeCount = 170;
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, trackId === 'coastal' ? 8.5 : 4.2, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5A402A', roughness: 0.92 });
      const crownGeo = trackId === 'coastal'
        ? new THREE.ConeGeometry(3.2, 2.2, 7)
        : new THREE.ConeGeometry(3.0, 9.5, 7);
      const crownMat = new THREE.MeshStandardMaterial({
        color: trackId === 'coastal' ? '#3E7A45' : '#244A34',
        roughness: 0.84,
      });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
      for (let i = 0; i < treeCount; i++) {
        const z = 140 - (i / treeCount) * 2380;
        const cx = getRoadX(z);
        const cy = getRoadY(z);
        const side = i % 2 === 0 ? 1 : -1;
        // On coastal track keep left side sparser to open the ocean vista
        const minOff = trackId === 'coastal' && side === -1 ? 24 : 14;
        const off = minOff + Math.random() * 48;
        const sc = 0.8 + Math.random() * 0.48;

        _dummy.position.set(cx + side * off, cy + (trackId === 'coastal' ? 4.0 : 1.9) * sc, z);
        _dummy.rotation.set(0, Math.random() * Math.PI, trackId === 'coastal' ? (Math.random() - 0.5) * 0.18 : 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        trunks.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(cx + side * off, cy + (trackId === 'coastal' ? 8.4 : 7.6) * sc, z);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        crowns.setMatrixAt(i, _dummy.matrix);
        _color.set(trackId === 'coastal' ? '#3E7A45' : '#244A34').offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
        crowns.setColorAt(i, _color);
      }
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      this.envGroup.add(trunks, crowns);

      // Distant mountain/cliff ridges
      const rockGeo = new THREE.ConeGeometry(42, 68, 6);
      const rockMat = new THREE.MeshStandardMaterial({
        color: trackId === 'coastal' ? '#9C6D4D' : '#586A7D',
        roughness: 0.92,
      });
      const rockCount = 46;
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
      for (let i = 0; i < rockCount; i++) {
        const z = 40 - i * 52;
        const cx = getRoadX(z);
        const cy = getRoadY(z);
        const side = trackId === 'coastal' ? 1 : (i % 2 === 0 ? -1 : 1);
        const off = 92 + Math.random() * 75;
        const sc = 0.75 + Math.random() * 1.1;
        _dummy.position.set(cx + side * off, cy + 20 * sc, z);
        _dummy.rotation.set(0, Math.random() * Math.PI, 0);
        _dummy.scale.set(sc * 1.25, sc, sc);
        _dummy.updateMatrix();
        rocks.setMatrixAt(i, _dummy.matrix);
      }
      rocks.computeBoundingSphere();
      this.envGroup.add(rocks);
      this.trackDisposables.push(trunkGeo, trunkMat, crownGeo, crownMat, rockGeo, rockMat);
    }

    this.buildArches(distanceMode, info.accentHex);
  }

  private buildArches(distanceMode: number, accentHex: string) {
    this.clearGroup(this.archGroup);
    const pillarGeo = new THREE.BoxGeometry(0.9, 10.5, 0.9);
    const beamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 3.6, 2.3, 0.85);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1E2530', metalness: 0.6, roughness: 0.38 });
    this.trackDisposables.push(pillarGeo, beamGeo, pillarMat);

    const markers: Array<{ m: number; label: string; checkered?: boolean }> = [
      { m: 0, label: 'START', checkered: true },
    ];
    for (let m = 100; m < distanceMode; m += 100) {
      markers.push({ m, label: `${m}M` });
    }
    markers.push({ m: distanceMode, label: 'FINISH', checkered: true });

    for (const marker of markers) {
      const z = -marker.m * WORLD_SCALE;
      const cx = getRoadX(z);
      const cy = getRoadY(z);
      const ang = getRoadTangentAngle(z);

      const g = new THREE.Group();
      g.position.set(cx, cy, z);
      g.rotation.y = ang;

      const left = new THREE.Mesh(pillarGeo, pillarMat);
      left.position.set(-(ROAD_WIDTH / 2 + 1.4), 5.25, 0);
      left.castShadow = true;
      const right = new THREE.Mesh(pillarGeo, pillarMat);
      right.position.set(ROAD_WIDTH / 2 + 1.4, 5.25, 0);
      right.castShadow = true;

      const tex = createBannerTexture(marker.label, accentHex, Boolean(marker.checkered));
      const beamMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.2 });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 9.2, 0);
      g.add(left, right, beam);

      if (marker.checkered) {
        const lineGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 2.2);
        lineGeo.rotateX(-Math.PI / 2);
        const lineMat = new THREE.MeshBasicMaterial({
          color: marker.m === 0 ? '#F8FAFC' : '#F59E0B',
          transparent: true,
          opacity: 0.82,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const line = new THREE.Mesh(lineGeo, lineMat);
        line.position.set(0, 0.05, 0);
        g.add(line);
        this.trackDisposables.push(lineGeo, lineMat);
      }

      this.archGroup.add(g);
      this.trackDisposables.push(tex, beamMat);
    }
  }

  private placeCarOnTrack(
    rig: CarRig,
    worldZ: number,
    laneOffsetX: number,
    speedKmh: number,
    rpm: number,
    nitro: boolean,
    shield: boolean,
    overdrive: boolean,
    slowed: boolean,
    dt: number,
    elapsedSec: number
  ) {
    const cx = getRoadX(worldZ);
    const cy = getRoadY(worldZ);
    const ang = getRoadTangentAngle(worldZ);
    const rx = Math.cos(ang);
    const rz = -Math.sin(ang);

    rig.root.position.set(cx + rx * laneOffsetX, cy, worldZ + rz * laneOffsetX);
    rig.root.rotation.y = ang;

    // Wheel spin proportional to speed
    const wheelDelta = (speedKmh / 3.6) * dt * 2.7;
    for (const w of rig.wheels) {
      w.rotation.x -= wheelDelta;
    }

    // Subtle body pitch (squat under acceleration/nitro) & micro engine rumble
    const targetPitch = nitro || overdrive ? 0.038 : speedKmh > 120 ? 0.018 : 0.0;
    const rumble = (rpm / 9000) * 0.008 * Math.sin(elapsedSec * 52);
    rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, targetPitch, 8, dt);
    rig.bodyGroup.position.y = rumble + (slowed ? Math.sin(elapsedSec * 40) * 0.025 : 0);

    // Exhaust flames driven by RPM & Nitro
    const rpmNorm = Math.max(0, (rpm - 4200) / 4800);
    const flameStrength = nitro || overdrive ? 1.55 : rpmNorm > 0.25 ? rpmNorm * 0.72 : 0;
    for (let i = 0; i < rig.flames.length; i++) {
      const f = rig.flames[i];
      if (flameStrength > 0.08) {
        const flicker = 0.75 + Math.sin(elapsedSec * 65 + i * 2.1) * 0.28;
        const len = flameStrength * flicker;
        f.visible = true;
        f.scale.set(0.85 + len * 0.25, 0.85 + len * 0.25, len);
      } else {
        f.visible = false;
      }
    }
    if (rig.flameLight) {
      rig.flameLight.intensity = flameStrength > 0.08 ? flameStrength * 4.5 : 0;
    }

    rig.taillightMat.emissiveIntensity = slowed ? 4.2 : nitro ? 3.5 : 1.9;
    rig.shieldMesh.visible = shield;
    if (shield) {
      rig.shieldMesh.rotation.y += dt * 1.4;
      const mat = rig.shieldMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.16 + Math.sin(elapsedSec * 6) * 0.05;
    }
  }

  private syncRivals(state: LiveSceneState, dt: number, elapsedSec: number, nowMs: number) {
    const activeIds = new Set<string>();
    for (const rival of state.rivals) {
      activeIds.add(rival.id);
      const hash = JSON.stringify(rival.car);
      let inst = this.rivals.get(rival.id);
      if (!inst || inst.carHash !== hash) {
        if (inst) {
          this.scene.remove(inst.rig.root);
          inst.rig.dispose();
        }
        const rig = buildCar(rival.car, false);
        this.scene.add(rig.root);
        inst = {
          rig,
          carHash: hash,
          smoothedZ: -rival.distance * WORLD_SCALE,
          smoothedX: LANE_OFFSETS[rival.lane] ?? 0,
        };
        this.rivals.set(rival.id, inst);
      }

      const targetZ = -rival.distance * WORLD_SCALE;
      const targetX = LANE_OFFSETS[rival.lane] ?? 0;
      inst.smoothedZ = THREE.MathUtils.damp(inst.smoothedZ, targetZ, 7, dt);
      inst.smoothedX = THREE.MathUtils.damp(inst.smoothedX, targetX, 6, dt);

      this.placeCarOnTrack(
        inst.rig,
        inst.smoothedZ,
        inst.smoothedX,
        rival.speedKmh,
        rival.rpm,
        rival.nitroUntil > nowMs,
        rival.shieldUntil > nowMs,
        rival.overdriveUntil > nowMs,
        rival.empSlowedUntil > nowMs,
        dt,
        elapsedSec
      );
    }

    for (const [id, inst] of this.rivals.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(inst.rig.root);
        inst.rig.dispose();
        this.rivals.delete(id);
      }
    }
  }

  private projectRivalLabels(state: LiveSceneState, nowMs: number) {
    if (state.mode !== 'race' || state.rivals.length === 0) {
      this.onRivalLabels([]);
      return;
    }
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const labels: ProjectedRivalLabel[] = [];

    for (const rival of state.rivals) {
      const inst = this.rivals.get(rival.id);
      if (!inst) continue;
      _vA.copy(inst.rig.root.position);
      _vA.y += 2.05;
      _vA.project(this.camera);
      const distDelta = Math.round(rival.distance - state.playerDistance);
      const inFront = _vA.z < 1 && _vA.z > -1;
      const sx = (_vA.x * 0.5 + 0.5) * width;
      const sy = (-_vA.y * 0.5 + 0.5) * height;
      const onScreen = inFront && sx > 40 && sx < width - 40 && sy > 48 && sy < height - 180;
      if (onScreen && Math.abs(distDelta) < 160) {
        labels.push({
          id: rival.id,
          name: rival.name,
          isBot: rival.isBot,
          x: sx,
          y: sy,
          distanceDelta: distDelta,
          wpm: rival.wpm,
          placement: rival.placement,
          shielded: rival.shieldUntil > nowMs,
          slowed: rival.empSlowedUntil > nowMs,
          visible: true,
        });
      }
    }
    this.onRivalLabels(labels);
  }

  private startLoop() {
    this.lastTime = performance.now();
    const tick = () => {
      if (this.destroyed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      const elapsedSec = now / 1000;
      const nowMs = Date.now();
      const state = this.getState();

      // Rebuild track if changed
      if (state.track !== this.currentTrack || state.distanceMode !== this.currentDistMode) {
        this.rebuildTrack(state.track, state.distanceMode);
      }

      // Rebuild player car if customization changed
      const carHash = JSON.stringify(state.playerCar);
      if (carHash !== this.playerCarHash) {
        this.scene.remove(this.playerRig.root);
        this.playerRig.dispose();
        this.playerRig = buildCar(state.playerCar, !this.isSoftwareGl);
        this.playerCarHash = carHash;
        this.scene.add(this.playerRig.root);
      }

      // EMP expanding ring trigger
      if (state.playerEmpFlash !== this.lastSeenEmpFlash) {
        this.lastSeenEmpFlash = state.playerEmpFlash;
        this.empAnimStart = now;
      }
      const empElapsed = (now - this.empAnimStart) / 1000;
      if (this.empAnimStart > 0 && empElapsed < 0.75) {
        this.playerRig.empRing.visible = true;
        const sc = 1 + empElapsed * 36;
        this.playerRig.empRing.scale.set(sc, sc, sc);
        const mat = this.playerRig.empRing.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, (1 - empElapsed / 0.75) * 0.75);
      } else {
        this.playerRig.empRing.visible = false;
      }

      let playerZ = 0;
      let playerLaneX = LANE_OFFSETS[state.playerLane] ?? -1.95;

      if (state.mode === 'race') {
        playerZ = -state.playerDistance * WORLD_SCALE;
        this.placeCarOnTrack(
          this.playerRig,
          playerZ,
          playerLaneX,
          state.playerSpeedKmh,
          state.playerRpm,
          state.playerNitro,
          state.playerShield,
          state.playerOverdrive,
          state.playerSlowed,
          dt,
          elapsedSec
        );
        this.syncRivals(state, dt, elapsedSec, nowMs);

        // Dynamic back-view chase camera
        const ang = getRoadTangentAngle(playerZ);
        const backX = Math.sin(ang);
        const backZ = Math.cos(ang);
        const speedNorm = Math.min(1, state.playerSpeedKmh / 290);
        const targetFov = 58 + speedNorm * 14 + (state.playerNitro ? 6 : 0);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        this.camera.updateProjectionMatrix();

        const shiftShake = nowMs - state.shiftKick < 180 ? (Math.random() - 0.5) * 0.14 : 0;
        const empShake = state.playerSlowed ? (Math.random() - 0.5) * 0.18 : 0;

        _camTarget.set(
          this.playerRig.root.position.x + backX * 8.6 + shiftShake + empShake,
          this.playerRig.root.position.y + 3.25 + (state.playerNitro ? -0.15 : 0) + empShake * 0.5,
          this.playerRig.root.position.z + backZ * 8.6
        );
        this.camera.position.lerp(_camTarget, 1 - Math.exp(-10 * dt));

        // Look slightly ahead and below center so the typing dock sits neatly below the car
        const aheadZ = playerZ - 26;
        _lookTarget.set(
          this.playerRig.root.position.x * 0.55 + getRoadX(aheadZ) * 0.45,
          this.playerRig.root.position.y + 0.55,
          aheadZ
        );
        this.camera.lookAt(_lookTarget);

        // Speed lines at high velocity or nitro
        const showLines = state.playerSpeedKmh > 145 || state.playerNitro;
        this.speedLineGroup.visible = showLines;
        if (showLines) {
          const lineSpeed = 75 + state.playerSpeedKmh * 0.55;
          for (const lm of this.speedLineMeshes) {
            lm.position.z += lineSpeed * dt;
            if (lm.position.z > -2) {
              lm.position.z = -38 - Math.random() * 14;
            }
          }
        }
      } else if (state.mode === 'garage') {
        this.speedLineGroup.visible = false;
        this.syncRivals({ ...state, rivals: [] }, dt, elapsedSec, nowMs);
        playerZ = -20;
        playerLaneX = 0;
        this.placeCarOnTrack(
          this.playerRig,
          playerZ,
          playerLaneX,
          0,
          1400,
          false,
          false,
          false,
          false,
          dt,
          elapsedSec
        );
        if (!this.garageDragging) {
          this.garageOrbitAngle += dt * 0.24;
        }
        const radius = 6.9;
        _vB.copy(this.playerRig.root.position);
        _camTarget.set(
          _vB.x + Math.sin(this.garageOrbitAngle) * radius,
          _vB.y + 1.15 + Math.sin(this.garagePitch) * 3.6,
          _vB.z + Math.cos(this.garageOrbitAngle) * radius
        );
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 6, dt);
        this.camera.updateProjectionMatrix();
        this.camera.position.lerp(_camTarget, 1 - Math.exp(-8 * dt));
        _vC.set(_vB.x, _vB.y + 0.65, _vB.z);
        this.camera.lookAt(_vC);
      } else {
        // Home / Lobby cruising backdrop
        this.speedLineGroup.visible = false;
        this.syncRivals({ ...state, rivals: [] }, dt, elapsedSec, nowMs);
        this.homeCruiseZ -= 18 * dt;
        if (this.homeCruiseZ < -1400) this.homeCruiseZ = -20;
        playerZ = this.homeCruiseZ;
        playerLaneX = -1.95;
        this.placeCarOnTrack(
          this.playerRig,
          playerZ,
          playerLaneX,
          95,
          3800,
          false,
          false,
          false,
          false,
          dt,
          elapsedSec
        );
        const ang = getRoadTangentAngle(playerZ);
        const sway = Math.sin(elapsedSec * 0.28) * 1.4;
        _camTarget.set(
          this.playerRig.root.position.x + Math.sin(ang) * 8.2 + sway,
          this.playerRig.root.position.y + 2.85,
          this.playerRig.root.position.z + Math.cos(ang) * 8.2
        );
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
        this.camera.updateProjectionMatrix();
        this.camera.position.lerp(_camTarget, 1 - Math.exp(-5 * dt));
        _lookTarget.set(
          this.playerRig.root.position.x + 0.4,
          this.playerRig.root.position.y + 1.0,
          playerZ - 18
        );
        this.camera.lookAt(_lookTarget);
      }

      // Keep shadow camera tightly centered around player car
      this.keyLight.position.set(
        this.playerRig.root.position.x + 28,
        this.playerRig.root.position.y + 42,
        this.playerRig.root.position.z + 20
      );
      this.keyLight.target.position.copy(this.playerRig.root.position);
      this.skyMesh.position.copy(this.camera.position);

      this.renderer.render(this.scene, this.camera);

      // Update floating rival nameplates periodically (every 2 frames)
      this.labelTick++;
      if (this.labelTick % 2 === 0) {
        this.projectRivalLabels(state, nowMs);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.destroyed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private stopLoop() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  public dispose() {
    this.destroyed = true;
    this.stopLoop();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.playerRig.dispose();
    for (const inst of this.rivals.values()) inst.rig.dispose();
    this.rivals.clear();
    for (const d of this.trackDisposables) d.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
