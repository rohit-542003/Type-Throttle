import * as THREE from 'three';
import { CarConfig, FLAME_HEX, RIM_HEX } from '../shared/types';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  flames: THREE.Mesh[];
  flameLight: THREE.PointLight | null;
  taillightMat: THREE.MeshStandardMaterial;
  shieldMesh: THREE.Mesh;
  empRing: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
  dispose: () => void;
}

let cachedShadowTexture: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTexture) return cachedShadowTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedShadowTexture = tex;
  return tex;
}

function createNumberPlateTexture(num: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = fgHex;
  ctx.font = '700 84px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num.slice(0, 2), 128, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCarPaintMaterial(config: CarConfig): THREE.MeshPhysicalMaterial {
  const finish = config.paintFinish;
  if (finish === 'matte') {
    return new THREE.MeshPhysicalMaterial({
      color: config.paintHex,
      metalness: 0.25,
      roughness: 0.58,
      clearcoat: 0.12,
      clearcoatRoughness: 0.6,
    });
  }
  if (finish === 'pearl') {
    return new THREE.MeshPhysicalMaterial({
      color: config.paintHex,
      metalness: 0.62,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: 0.35,
      iridescenceIOR: 1.35,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: config.paintHex,
    metalness: 0.78,
    roughness: 0.24,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
  });
}

function addWheel(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  rimMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  caliperMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(x, y, z);

  // Tire cylinder
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheelPivot.add(tire);
  disposables.push(tireGeo);

  // Inner metallic rim barrel
  const rimGeo = new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.015, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheelPivot.add(rim);
  disposables.push(rimGeo);

  // Center lock hub
  const hubGeo = new THREE.CylinderGeometry(radius * 0.18, radius * 0.22, width + 0.05, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, caliperMat);
  wheelPivot.add(hub);
  disposables.push(hubGeo);

  // 5 spoke bars on outer face
  const sideSign = x >= 0 ? 1 : -1;
  const spokeGeo = new THREE.BoxGeometry(0.03, radius * 0.62, 0.045);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(
      sideSign * (width * 0.48),
      Math.cos(angle) * radius * 0.3,
      Math.sin(angle) * radius * 0.3
    );
    spoke.rotation.x = angle;
    wheelPivot.add(spoke);
  }
  disposables.push(spokeGeo);

  parent.add(wheelPivot);
  return wheelPivot;
}

function addSpoiler(
  bodyGroup: THREE.Group,
  style: CarConfig['spoiler'],
  chassis: CarConfig['chassis'],
  paintMat: THREE.MeshPhysicalMaterial,
  carbonMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>
) {
  if (style === 'none') return;
  const rearZ = chassis === 'formula' ? 1.88 : chassis === 'hyper' ? 1.98 : 1.96;
  const deckY = chassis === 'formula' ? 0.62 : chassis === 'hyper' ? 0.78 : 0.9;

  if (style === 'lip') {
    const lipGeo = new THREE.BoxGeometry(chassis === 'formula' ? 1.5 : 1.62, 0.09, 0.24);
    const lip = new THREE.Mesh(lipGeo, paintMat);
    lip.position.set(0, deckY + 0.06, rearZ);
    lip.rotation.x = -0.25;
    lip.castShadow = true;
    bodyGroup.add(lip);
    disposables.push(lipGeo);
    return;
  }

  const wingWidth = style === 'aero' ? 2.12 : 1.88;
  const wingHeight = chassis === 'formula' ? 0.42 : style === 'aero' ? 0.38 : 0.3;

  // Dual swan-neck pylons
  const strutGeo = new THREE.BoxGeometry(0.06, wingHeight, 0.22);
  const strutOffsets = chassis === 'formula' ? [-0.34, 0.34] : [-0.46, 0.46];
  for (const ox of strutOffsets) {
    const strut = new THREE.Mesh(strutGeo, carbonMat);
    strut.position.set(ox, deckY + wingHeight * 0.5, rearZ - 0.04);
    strut.rotation.x = 0.16;
    strut.castShadow = true;
    bodyGroup.add(strut);
  }
  disposables.push(strutGeo);

  // Main airfoil blade
  const bladeGeo = new THREE.BoxGeometry(wingWidth, 0.055, style === 'aero' ? 0.38 : 0.28);
  const blade = new THREE.Mesh(bladeGeo, style === 'aero' ? carbonMat : paintMat);
  blade.position.set(0, deckY + wingHeight, rearZ + 0.02);
  blade.rotation.x = -0.14;
  blade.castShadow = true;
  bodyGroup.add(blade);
  disposables.push(bladeGeo);

  // Secondary upper flap for aero wing
  if (style === 'aero') {
    const flapGeo = new THREE.BoxGeometry(wingWidth - 0.06, 0.04, 0.18);
    const flap = new THREE.Mesh(flapGeo, paintMat);
    flap.position.set(0, deckY + wingHeight + 0.08, rearZ + 0.14);
    flap.rotation.x = -0.28;
    bodyGroup.add(flap);
    disposables.push(flapGeo);
  }

  // Side endplates
  const plateGeo = new THREE.BoxGeometry(0.035, 0.22, style === 'aero' ? 0.52 : 0.36);
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(plateGeo, paintMat);
    plate.position.set(side * (wingWidth / 2), deckY + wingHeight - 0.01, rearZ + 0.04);
    plate.castShadow = true;
    bodyGroup.add(plate);
  }
  disposables.push(plateGeo);
}

function addLiveryStripes(
  bodyGroup: THREE.Group,
  config: CarConfig,
  stripeMat: THREE.MeshPhysicalMaterial,
  disposables: Array<{ dispose: () => void }>
) {
  if (config.stripe === 'none') return;
  const topY = config.chassis === 'formula' ? 0.725 : config.chassis === 'hyper' ? 0.805 : 0.945;
  const roofY = config.chassis === 'formula' ? 0.92 : config.chassis === 'hyper' ? 1.155 : 1.245;

  if (config.stripe === 'center') {
    const geo = new THREE.BoxGeometry(0.18, 0.02, 3.85);
    for (const ox of [-0.14, 0.14]) {
      const s = new THREE.Mesh(geo, stripeMat);
      s.position.set(ox, topY, 0.05);
      bodyGroup.add(s);
    }
    const roofGeo = new THREE.BoxGeometry(0.18, 0.02, 1.38);
    for (const ox of [-0.14, 0.14]) {
      const r = new THREE.Mesh(roofGeo, stripeMat);
      r.position.set(ox, roofY, 0.02);
      bodyGroup.add(r);
    }
    disposables.push(geo, roofGeo);
  } else if (config.stripe === 'offset') {
    const geo = new THREE.BoxGeometry(0.32, 0.02, 3.85);
    const s = new THREE.Mesh(geo, stripeMat);
    s.position.set(-0.36, topY, 0.05);
    bodyGroup.add(s);
    const roofGeo = new THREE.BoxGeometry(0.32, 0.02, 1.35);
    const r = new THREE.Mesh(roofGeo, stripeMat);
    r.position.set(-0.36, roofY, 0.02);
    bodyGroup.add(r);
    disposables.push(geo, roofGeo);
  } else if (config.stripe === 'side') {
    const widthX = config.chassis === 'formula' ? 0.68 : 0.97;
    const geo = new THREE.BoxGeometry(0.025, 0.14, 2.5);
    for (const side of [-1, 1]) {
      const s = new THREE.Mesh(geo, stripeMat);
      s.position.set(side * widthX, 0.56, 0.05);
      bodyGroup.add(s);
    }
    disposables.push(geo);
  }
}

export function buildCar(config: CarConfig, includeLight = false): CarRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = createCarPaintMaterial(config);
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: config.stripeHex,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.85,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#171B22',
    metalness: 0.25,
    roughness: 0.62,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0B1320',
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const rimCfg = RIM_HEX[config.rimFinish];
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimCfg.color,
    metalness: rimCfg.metalness,
    roughness: rimCfg.roughness,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#141619',
    metalness: 0.05,
    roughness: 0.88,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    metalness: 0.55,
    roughness: 0.35,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#D5DCE6',
    metalness: 0.96,
    roughness: 0.16,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#FF2A2A',
    emissive: '#FF1A1A',
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#FFF7E0',
    emissive: '#FFE8B0',
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });
  const flameHex = FLAME_HEX[config.flameColor];
  const flameMat = new THREE.MeshBasicMaterial({
    color: flameHex,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  disposables.push(
    paintMat,
    stripeMat,
    carbonMat,
    glassMat,
    rimMat,
    tireMat,
    caliperMat,
    chromeMat,
    taillightMat,
    headlightMat,
    flameMat
  );

  // Soft radial contact shadow grounded slightly above road y=0.015
  const shadowGeo = new THREE.PlaneGeometry(2.7, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);
  disposables.push(shadowGeo, shadowMat);

  const wheels: THREE.Object3D[] = [];
  const flames: THREE.Mesh[] = [];
  let exhaustPositions: Array<[number, number, number]> = [];

  if (config.chassis === 'formula') {
    // Open-wheel Formula racer silhouette
    const floorGeo = new THREE.BoxGeometry(1.5, 0.08, 4.35);
    const floor = new THREE.Mesh(floorGeo, carbonMat);
    floor.position.set(0, 0.18, 0);
    floor.castShadow = true;
    bodyGroup.add(floor);
    disposables.push(floorGeo);

    // Tapered central monocoque fuselage
    const hullGeo = new THREE.BoxGeometry(0.68, 0.44, 3.6);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.position.set(0, 0.44, 0.05);
    hull.castShadow = true;
    bodyGroup.add(hull);
    disposables.push(hullGeo);

    // Nose cone tapering forward (-Z)
    const noseGeo = new THREE.CylinderGeometry(0.14, 0.34, 1.35, 10);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, paintMat);
    nose.position.set(0, 0.35, -1.9);
    nose.castShadow = true;
    bodyGroup.add(nose);
    disposables.push(noseGeo);

    // Sidepods
    const podGeo = new THREE.BoxGeometry(0.42, 0.32, 1.9);
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(podGeo, paintMat);
      pod.position.set(side * 0.52, 0.38, 0.45);
      pod.castShadow = true;
      bodyGroup.add(pod);
    }
    disposables.push(podGeo);

    // Airbox & engine cover fin
    const finGeo = new THREE.BoxGeometry(0.32, 0.42, 1.15);
    const fin = new THREE.Mesh(finGeo, paintMat);
    fin.position.set(0, 0.78, 0.85);
    fin.castShadow = true;
    bodyGroup.add(fin);
    disposables.push(finGeo);

    // Driver helmet + halo
    const helmetGeo = new THREE.SphereGeometry(0.19, 14, 12);
    const helmet = new THREE.Mesh(helmetGeo, stripeMat);
    helmet.position.set(0, 0.76, -0.05);
    bodyGroup.add(helmet);
    const visorGeo = new THREE.BoxGeometry(0.28, 0.09, 0.14);
    const visor = new THREE.Mesh(visorGeo, glassMat);
    visor.position.set(0, 0.77, -0.2);
    bodyGroup.add(visor);
    const haloGeo = new THREE.TorusGeometry(0.3, 0.032, 8, 16, Math.PI);
    haloGeo.rotateX(Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, carbonMat);
    halo.position.set(0, 0.84, -0.15);
    bodyGroup.add(halo);
    disposables.push(helmetGeo, visorGeo, haloGeo);

    // Front wing
    const fWingGeo = new THREE.BoxGeometry(2.02, 0.06, 0.42);
    const fWing = new THREE.Mesh(fWingGeo, carbonMat);
    fWing.position.set(0, 0.2, -2.28);
    fWing.castShadow = true;
    bodyGroup.add(fWing);
    disposables.push(fWingGeo);

    // Suspension wishbones
    const wishGeo = new THREE.BoxGeometry(1.9, 0.05, 0.08);
    for (const wz of [-1.42, 1.38]) {
      const bar = new THREE.Mesh(wishGeo, carbonMat);
      bar.position.set(0, 0.34, wz);
      bodyGroup.add(bar);
    }
    disposables.push(wishGeo);

    // Taillight rain beacon
    const rainGeo = new THREE.BoxGeometry(0.16, 0.2, 0.06);
    const rain = new THREE.Mesh(rainGeo, taillightMat);
    rain.position.set(0, 0.36, 2.02);
    bodyGroup.add(rain);
    disposables.push(rainGeo);

    // Wheels (wider rear slicks)
    wheels.push(addWheel(root, -0.98, 0.34, -1.42, 0.34, 0.3, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 0.98, 0.34, -1.42, 0.34, 0.3, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, -1.04, 0.38, 1.38, 0.38, 0.44, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 1.04, 0.38, 1.38, 0.38, 0.44, rimMat, tireMat, caliperMat, disposables));

    exhaustPositions = [[0, 0.48, 2.08]];
  } else if (config.chassis === 'hyper') {
    // Low-slung Hyper Wedge supercar
    const underGeo = new THREE.BoxGeometry(2.04, 0.14, 4.3);
    const under = new THREE.Mesh(underGeo, carbonMat);
    under.position.set(0, 0.21, 0);
    under.castShadow = true;
    bodyGroup.add(under);
    disposables.push(underGeo);

    // Sculpted extruded wedge side profile
    const shape = new THREE.Shape();
    shape.moveTo(-2.12, 0.24);
    shape.lineTo(-2.05, 0.56);
    shape.lineTo(-1.0, 0.78);
    shape.lineTo(-0.2, 1.13);
    shape.lineTo(0.8, 1.11);
    shape.lineTo(1.75, 0.84);
    shape.lineTo(2.08, 0.72);
    shape.lineTo(2.12, 0.28);
    shape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.76,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    });
    hullGeo.rotateY(-Math.PI / 2);
    hullGeo.translate(0.88, 0, 0);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);
    disposables.push(hullGeo);

    // Low canopy glass
    const canopyGeo = new THREE.BoxGeometry(1.42, 0.34, 1.55);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 0.96, -0.05);
    bodyGroup.add(canopy);
    disposables.push(canopyGeo);

    // Side air intakes
    const intakeGeo = new THREE.BoxGeometry(0.14, 0.28, 1.05);
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(intakeGeo, carbonMat);
      intake.position.set(side * 0.95, 0.56, 0.65);
      bodyGroup.add(intake);
    }
    disposables.push(intakeGeo);

    // Rear diffuser fins
    const diffGeo = new THREE.BoxGeometry(1.72, 0.22, 0.16);
    const diff = new THREE.Mesh(diffGeo, carbonMat);
    diff.position.set(0, 0.3, 2.08);
    bodyGroup.add(diff);
    const finGeo = new THREE.BoxGeometry(0.04, 0.24, 0.26);
    for (const fx of [-0.6, -0.2, 0.2, 0.6]) {
      const fin = new THREE.Mesh(finGeo, carbonMat);
      fin.position.set(fx, 0.29, 2.1);
      bodyGroup.add(fin);
    }
    disposables.push(diffGeo, finGeo);

    // Continuous blade LED taillight
    const tailGeo = new THREE.BoxGeometry(1.76, 0.08, 0.06);
    const tail = new THREE.Mesh(tailGeo, taillightMat);
    tail.position.set(0, 0.68, 2.13);
    bodyGroup.add(tail);
    disposables.push(tailGeo);

    // Headlights
    const headGeo = new THREE.BoxGeometry(0.42, 0.06, 0.08);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(headGeo, headlightMat);
      h.position.set(side * 0.66, 0.52, -2.14);
      bodyGroup.add(h);
    }
    disposables.push(headGeo);

    wheels.push(addWheel(root, -0.94, 0.35, -1.32, 0.35, 0.28, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 0.94, 0.35, -1.32, 0.35, 0.28, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, -0.98, 0.38, 1.32, 0.38, 0.36, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 0.98, 0.38, 1.32, 0.38, 0.36, rimMat, tireMat, caliperMat, disposables));

    exhaustPositions = [
      [-0.24, 0.54, 2.18],
      [0.24, 0.54, 2.18],
    ];
  } else {
    // GT Coupe silhouette (classic motorsport widebody)
    const splitterGeo = new THREE.BoxGeometry(1.98, 0.14, 4.28);
    const splitter = new THREE.Mesh(splitterGeo, carbonMat);
    splitter.position.set(0, 0.22, 0);
    splitter.castShadow = true;
    bodyGroup.add(splitter);
    disposables.push(splitterGeo);

    // Main lower sculpted body
    const lowerGeo = new THREE.BoxGeometry(1.92, 0.52, 4.18);
    const lower = new THREE.Mesh(lowerGeo, paintMat);
    lower.position.set(0, 0.56, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    bodyGroup.add(lower);
    disposables.push(lowerGeo);

    // Flared rear fenders for muscular back-view stance
    const fenderGeo = new THREE.BoxGeometry(0.18, 0.42, 1.35);
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(fenderGeo, paintMat);
      f.position.set(side * 0.96, 0.56, 1.28);
      f.castShadow = true;
      bodyGroup.add(f);
    }
    disposables.push(fenderGeo);

    // Hood bulge
    const hoodGeo = new THREE.BoxGeometry(1.42, 0.12, 1.45);
    const hood = new THREE.Mesh(hoodGeo, paintMat);
    hood.position.set(0, 0.85, -1.18);
    hood.rotation.x = 0.06;
    bodyGroup.add(hood);
    disposables.push(hoodGeo);

    // Greenhouse cabin + sloped rear window
    const cabinGeo = new THREE.BoxGeometry(1.48, 0.42, 1.72);
    const cabin = new THREE.Mesh(cabinGeo, paintMat);
    cabin.position.set(0, 1.02, 0.12);
    cabin.castShadow = true;
    bodyGroup.add(cabin);
    disposables.push(cabinGeo);

    // Rear & side dark tinted glass
    const rearGlassGeo = new THREE.BoxGeometry(1.3, 0.34, 0.08);
    const rearGlass = new THREE.Mesh(rearGlassGeo, glassMat);
    rearGlass.position.set(0, 1.02, 0.99);
    rearGlass.rotation.x = 0.25;
    bodyGroup.add(rearGlass);
    const frontGlass = new THREE.Mesh(rearGlassGeo, glassMat);
    frontGlass.position.set(0, 1.02, -0.75);
    frontGlass.rotation.x = -0.28;
    bodyGroup.add(frontGlass);
    const sideGlassGeo = new THREE.BoxGeometry(1.52, 0.28, 1.28);
    const sideGlass = new THREE.Mesh(sideGlassGeo, glassMat);
    sideGlass.position.set(0, 1.02, 0.1);
    bodyGroup.add(sideGlass);
    disposables.push(rearGlassGeo, sideGlassGeo);

    // Rear bumper diffuser
    const diffGeo = new THREE.BoxGeometry(1.66, 0.22, 0.16);
    const diff = new THREE.Mesh(diffGeo, carbonMat);
    diff.position.set(0, 0.32, 2.09);
    bodyGroup.add(diff);
    disposables.push(diffGeo);

    // Twin wide LED taillights
    const tailGeo = new THREE.BoxGeometry(0.54, 0.11, 0.06);
    for (const side of [-1, 1]) {
      const t = new THREE.Mesh(tailGeo, taillightMat);
      t.position.set(side * 0.62, 0.68, 2.1);
      bodyGroup.add(t);
    }
    const barGeo = new THREE.BoxGeometry(0.7, 0.04, 0.05);
    const bar = new THREE.Mesh(barGeo, taillightMat);
    bar.position.set(0, 0.68, 2.1);
    bodyGroup.add(bar);
    disposables.push(tailGeo, barGeo);

    // Headlights
    const headGeo = new THREE.BoxGeometry(0.42, 0.11, 0.06);
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(headGeo, headlightMat);
      h.position.set(side * 0.66, 0.62, -2.1);
      bodyGroup.add(h);
    }
    disposables.push(headGeo);

    wheels.push(addWheel(root, -0.94, 0.36, -1.32, 0.36, 0.28, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 0.94, 0.36, -1.32, 0.36, 0.28, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, -0.98, 0.37, 1.32, 0.37, 0.34, rimMat, tireMat, caliperMat, disposables));
    wheels.push(addWheel(root, 0.98, 0.37, 1.32, 0.37, 0.34, rimMat, tireMat, caliperMat, disposables));

    exhaustPositions = [
      [-0.56, 0.32, 2.16],
      [-0.4, 0.32, 2.16],
      [0.4, 0.32, 2.16],
      [0.56, 0.32, 2.16],
    ];
  }

  // Rear racing number plate
  const plateTex = createNumberPlateTexture(config.number, '#F8FAFC', '#0F172A');
  const plateGeo = new THREE.PlaneGeometry(0.54, 0.24);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.45,
    metalness: 0.1,
  });
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.set(0, config.chassis === 'formula' ? 0.64 : 0.52, config.chassis === 'formula' ? 2.0 : 2.14);
  bodyGroup.add(plate);
  disposables.push(plateTex, plateGeo, plateMat);

  // Exhaust tips & animated flame cones
  const tipGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.18, 10);
  tipGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.068, 0.72, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.36);

  for (const [ex, ey, ez] of exhaustPositions) {
    const tip = new THREE.Mesh(tipGeo, chromeMat);
    tip.position.set(ex, ey, ez - 0.04);
    bodyGroup.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, ey, ez + 0.04);
    flame.scale.set(0.01, 0.01, 0.01);
    bodyGroup.add(flame);
    flames.push(flame);
  }
  disposables.push(tipGeo, flameGeo);

  let flameLight: THREE.PointLight | null = null;
  if (includeLight) {
    flameLight = new THREE.PointLight(flameHex, 0, 7);
    flameLight.position.set(0, 0.45, 2.75);
    bodyGroup.add(flameLight);
  }

  // Livery stripes & rear wing
  addLiveryStripes(bodyGroup, config, stripeMat, disposables);
  addSpoiler(bodyGroup, config.spoiler, config.chassis, paintMat, carbonMat, disposables);

  // Aero Shield translucent dome (shown when shield power-up is active)
  const shieldGeo = new THREE.SphereGeometry(2.55, 22, 16);
  shieldGeo.scale(0.66, 0.42, 1.05);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: '#06B6D4',
    transparent: true,
    opacity: 0.22,
    wireframe: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.position.set(0, 0.65, 0);
  shieldMesh.visible = false;
  root.add(shieldMesh);
  disposables.push(shieldGeo, shieldMat);

  // EMP expanding shockwave ring
  const empGeo = new THREE.RingGeometry(0.8, 1.15, 32);
  empGeo.rotateX(-Math.PI / 2);
  const empMat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const empRing = new THREE.Mesh(empGeo, empMat);
  empRing.position.set(0, 0.35, 0);
  empRing.visible = false;
  root.add(empRing);
  disposables.push(empGeo, empMat);

  return {
    root,
    bodyGroup,
    wheels,
    flames,
    flameLight,
    taillightMat,
    shieldMesh,
    empRing,
    disposables,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
