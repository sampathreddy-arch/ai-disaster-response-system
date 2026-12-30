import * as THREE from 'three';

export interface ProceduralTextureSet {
  groundColor: THREE.CanvasTexture;
  asphaltColor: THREE.CanvasTexture;
  waterColor: THREE.CanvasTexture;
  facadeLight: THREE.CanvasTexture;
  facadeEmissive: THREE.CanvasTexture;
  helipad: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  options: { repeatX?: number; repeatY?: number; srgb?: boolean } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options.repeatX || options.repeatY) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  if (options.srgb !== false) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const rand = seededRandom(202604);

  // 1. Concrete / Urban Grid Base Ground
  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = 512;
  groundCanvas.height = 512;
  const gCtx = groundCanvas.getContext('2d')!;
  gCtx.fillStyle = '#d9dfe6';
  gCtx.fillRect(0, 0, 512, 512);
  // Subtle block paving variation
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const v = Math.floor(212 + (rand() - 0.5) * 14);
      gCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 9})`;
      gCtx.fillRect(x, y, 64, 64);
    }
  }
  // Fine aggregate grit
  for (let i = 0; i < 3200; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const alpha = 0.03 + rand() * 0.04;
    gCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(80,95,112,${alpha})`;
    gCtx.fillRect(px, py, 2, 2);
  }
  // Hairline urban block joints
  gCtx.strokeStyle = 'rgba(120,136,154,0.22)';
  gCtx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 64) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();
  }
  const groundColor = configureTexture(groundCanvas, maxAnisotropy, { repeatX: 8, repeatY: 6 });

  // 2. Asphalt Road Deck with Center Markings
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 256;
  roadCanvas.height = 256;
  const rCtx = roadCanvas.getContext('2d')!;
  rCtx.fillStyle = '#475569';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const shade = 58 + Math.floor(rand() * 28);
    rCtx.fillStyle = `rgba(${shade},${shade + 5},${shade + 12},0.35)`;
    rCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  // Side shoulder lines
  rCtx.fillStyle = 'rgba(226,232,240,0.45)';
  rCtx.fillRect(0, 12, 256, 5);
  rCtx.fillRect(0, 239, 256, 5);
  // Dashed center line
  rCtx.fillStyle = 'rgba(241,245,249,0.58)';
  for (let x = 8; x < 256; x += 64) {
    rCtx.fillRect(x, 124, 34, 8);
  }
  const asphaltColor = configureTexture(roadCanvas, maxAnisotropy, { repeatX: 2, repeatY: 1 });

  // 3. Azure River Ripple Surface
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = 512;
  waterCanvas.height = 256;
  const wCtx = waterCanvas.getContext('2d')!;
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, '#4f9ec7');
  wGrad.addColorStop(0.5, '#6cb4d8');
  wGrad.addColorStop(1, '#4893ba');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) {
    const rx = rand() * 512;
    const ry = rand() * 256;
    const len = 24 + rand() * 72;
    wCtx.strokeStyle = rand() > 0.35 ? 'rgba(225,245,255,0.22)' : 'rgba(20,74,108,0.18)';
    wCtx.lineWidth = 1.5 + rand() * 2;
    wCtx.beginPath();
    wCtx.moveTo(rx, ry);
    wCtx.quadraticCurveTo(rx + len * 0.5, ry + (rand() - 0.5) * 6, rx + len, ry);
    wCtx.stroke();
  }
  const waterColor = configureTexture(waterCanvas, maxAnisotropy, { repeatX: 4, repeatY: 1 });

  // 4. Architectural Curtain-Wall Facade (Day + Night Emissive)
  const facCanvas = document.createElement('canvas');
  facCanvas.width = 256;
  facCanvas.height = 512;
  const fCtx = facCanvas.getContext('2d')!;
  const emCanvas = document.createElement('canvas');
  emCanvas.width = 256;
  emCanvas.height = 512;
  const eCtx = emCanvas.getContext('2d')!;

  fCtx.fillStyle = '#d3dbe5';
  fCtx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 18;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    // Slab band
    fCtx.fillStyle = r % 6 === 0 ? '#aeb9c7' : '#cbd5e1';
    fCtx.fillRect(0, r * rh, 256, 4);
    for (let c = 0; c < cols; c++) {
      const litRoll = rand();
      fCtx.fillStyle = litRoll > 0.72 ? '#7ea3c4' : litRoll > 0.25 ? '#4c6d8e' : '#3a536e';
      fCtx.fillRect(c * cw + 4, r * rh + 6, cw - 8, rh - 10);
      if (litRoll > 0.55) {
        eCtx.fillStyle = litRoll > 0.85 ? '#ffe4ad' : '#93c5fd';
        eCtx.fillRect(c * cw + 5, r * rh + 7, cw - 10, rh - 12);
      }
    }
  }
  const facadeLight = configureTexture(facCanvas, maxAnisotropy);
  const facadeEmissive = configureTexture(emCanvas, maxAnisotropy);

  // 5. Hospital Helipad Emblem
  const heliCanvas = document.createElement('canvas');
  heliCanvas.width = 256;
  heliCanvas.height = 256;
  const hCtx = heliCanvas.getContext('2d')!;
  hCtx.fillStyle = '#334155';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.strokeStyle = '#facc15';
  hCtx.lineWidth = 10;
  hCtx.beginPath();
  hCtx.arc(128, 128, 96, 0, Math.PI * 2);
  hCtx.stroke();
  hCtx.fillStyle = '#f8fafc';
  // Crisp geometric H
  hCtx.fillRect(88, 76, 22, 104);
  hCtx.fillRect(146, 76, 22, 104);
  hCtx.fillRect(88, 118, 80, 20);
  const helipad = configureTexture(heliCanvas, maxAnisotropy);

  return {
    groundColor,
    asphaltColor,
    waterColor,
    facadeLight,
    facadeEmissive,
    helipad,
    dispose: () => {
      groundColor.dispose();
      asphaltColor.dispose();
      waterColor.dispose();
      facadeLight.dispose();
      facadeEmissive.dispose();
      helipad.dispose();
    },
  };
}
