import * as THREE from 'three';
import { FighterId } from './types';

let cachedToonGradient: THREE.DataTexture | null = null;

/** Crisp 4-band anime cel-shading gradient map for MeshToonMaterial */
export function getToonGradient(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;
  const data = new Uint8Array([
    85, 85, 95, 255,
    145, 145, 158, 255,
    215, 215, 222, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  tex.userData.__sharedAsset = true;
  cachedToonGradient = tex;
  return tex;
}

/** High-res 512x512 Anime Face Decal CanvasTexture (transparent background, fitted cleanly onto front face plane!) */
export function createFaceDecalTexture(id: FighterId, tint: { brows?: number; marks?: number } = {}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const eyeY = 235;
  const color = (hex: number | undefined, original: string) => hex === undefined
    ? original : `#${hex.toString(16).padStart(6, '0')}`;

  if (id === 'gojo') {
    // Sharp white-lashed brows
    ctx.fillStyle = color(tint.brows, '#e2e8f0');
    ctx.fillRect(cx - 120, eyeY - 46, 86, 12);
    ctx.fillRect(cx + 34, eyeY - 46, 86, 12);

    // Subtle nose shadow
    ctx.fillStyle = 'rgba(130, 75, 55, 0.55)';
    ctx.beginPath();
    ctx.moveTo(cx, eyeY + 25);
    ctx.lineTo(cx - 10, eyeY + 62);
    ctx.lineTo(cx + 8, eyeY + 66);
    ctx.closePath();
    ctx.fill();

    // Confident Gojo smirk
    ctx.strokeStyle = '#5c2d23';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 42, eyeY + 110);
    ctx.quadraticCurveTo(cx + 8, eyeY + 132, cx + 56, eyeY + 98);
    ctx.stroke();
  } else if (id === 'whitebeard') {
    // Fierce Yonko furrowed eyebrows (clearly visible above eyes!)
    ctx.fillStyle = color(tint.brows, '#0f172a');
    ctx.beginPath();
    ctx.moveTo(cx - 148, eyeY - 58);
    ctx.lineTo(cx - 26, eyeY - 24);
    ctx.lineTo(cx - 32, eyeY - 4);
    ctx.lineTo(cx - 148, eyeY - 34);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 148, eyeY - 58);
    ctx.lineTo(cx + 26, eyeY - 24);
    ctx.lineTo(cx + 32, eyeY - 4);
    ctx.lineTo(cx + 148, eyeY - 34);
    ctx.fill();

    // Cheekbone battle creases
    ctx.strokeStyle = color(tint.marks, 'rgba(110, 55, 35, 0.65)');
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 115, eyeY + 38);
    ctx.lineTo(cx - 72, eyeY + 62);
    ctx.moveTo(cx + 115, eyeY + 38);
    ctx.lineTo(cx + 72, eyeY + 62);
    ctx.stroke();

    // Strong nose bridge
    ctx.fillStyle = 'rgba(115, 58, 38, 0.6)';
    ctx.beginPath();
    ctx.moveTo(cx - 8, eyeY + 6);
    ctx.lineTo(cx - 18, eyeY + 58);
    ctx.lineTo(cx + 18, eyeY + 58);
    ctx.lineTo(cx + 8, eyeY + 6);
    ctx.closePath();
    ctx.fill();

    // Stern battle grin (under the mustache!)
    ctx.fillStyle = '#6b1515';
    ctx.beginPath();
    ctx.roundRect(cx - 56, eyeY + 112, 112, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 48, eyeY + 116, 96, 12);
  } else if (id === 'itadori') {
    // Sharp determined dark brows
    ctx.fillStyle = color(tint.brows, '#18181b');
    ctx.beginPath();
    ctx.moveTo(cx - 122, eyeY - 48);
    ctx.lineTo(cx - 26, eyeY - 30);
    ctx.lineTo(cx - 30, eyeY - 16);
    ctx.lineTo(cx - 122, eyeY - 34);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 122, eyeY - 48);
    ctx.lineTo(cx + 26, eyeY - 30);
    ctx.lineTo(cx + 30, eyeY - 16);
    ctx.lineTo(cx + 122, eyeY - 34);
    ctx.fill();

    // Iconic under-eye Sukuna eye slits
    ctx.strokeStyle = color(tint.marks, '#3f2e26');
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 105, eyeY + 32);
    ctx.quadraticCurveTo(cx - 75, eyeY + 42, cx - 45, eyeY + 30);
    ctx.moveTo(cx + 45, eyeY + 30);
    ctx.quadraticCurveTo(cx + 75, eyeY + 42, cx + 105, eyeY + 32);
    ctx.stroke();

    // Shibuya scar across nose bridge/forehead + lip corner scar
    ctx.fillStyle = color(tint.marks, '#991b1b');
    ctx.beginPath();
    ctx.moveTo(cx - 12, eyeY - 22);
    ctx.lineTo(cx + 10, eyeY - 38);
    ctx.lineTo(cx - 4, eyeY + 38);
    ctx.lineTo(cx - 18, eyeY + 26);
    ctx.closePath();
    ctx.fill();

    // Nose
    ctx.fillStyle = 'rgba(130, 70, 50, 0.55)';
    ctx.beginPath();
    ctx.moveTo(cx, eyeY + 28);
    ctx.lineTo(cx - 9, eyeY + 58);
    ctx.lineTo(cx + 7, eyeY + 60);
    ctx.closePath();
    ctx.fill();

    // Serious determined mouth + small mouth corner scar
    ctx.strokeStyle = '#4a251d';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 42, eyeY + 112);
    ctx.quadraticCurveTo(cx, eyeY + 106, cx + 44, eyeY + 112);
    ctx.stroke();

    ctx.strokeStyle = color(tint.marks, '#991b1b');
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx + 34, eyeY + 98);
    ctx.lineTo(cx + 46, eyeY + 122);
    ctx.stroke();
  } else {
    // Simon: energetic anime brows + heroic grin
    ctx.fillStyle = color(tint.brows, '#1e3a8a');
    ctx.beginPath();
    ctx.moveTo(cx - 125, eyeY - 52);
    ctx.lineTo(cx - 28, eyeY - 34);
    ctx.lineTo(cx - 32, eyeY - 18);
    ctx.lineTo(cx - 125, eyeY - 34);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 125, eyeY - 52);
    ctx.lineTo(cx + 28, eyeY - 34);
    ctx.lineTo(cx + 32, eyeY - 18);
    ctx.lineTo(cx + 125, eyeY - 34);
    ctx.fill();

    // Nose
    ctx.fillStyle = 'rgba(130, 70, 50, 0.55)';
    ctx.beginPath();
    ctx.moveTo(cx, eyeY + 24);
    ctx.lineTo(cx - 10, eyeY + 56);
    ctx.lineTo(cx + 6, eyeY + 58);
    ctx.closePath();
    ctx.fill();

    // Heroic shout/grin
    ctx.fillStyle = '#881337';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 108, 44, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 36, eyeY + 90, 72, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Legacy wrapper kept for backwards compatibility */
export function createFaceTexture(id: FighterId): THREE.CanvasTexture {
  return createFaceDecalTexture(id);
}

/** Cracked stone battleground arena floor texture */
export function createArenaFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm weathered stone base (inspired by classic Toshinden / Tenkaichi stone arenas!)
  const rad = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  rad.addColorStop(0, '#555d73');
  rad.addColorStop(0.6, '#3d4559');
  rad.addColorStop(1, '#262c3d');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // Stone grain speckles
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y, s, s);
  }

  // Carved stone slabs & radial joints
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 2;
  for (const r of [64, 128, 192, 244]) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 64, 256 + Math.sin(a) * 64);
    ctx.lineTo(256 + Math.cos(a) * 252, 256 + Math.sin(a) * 252);
    ctx.stroke();
  }

  // Stylized battle cracks
  ctx.strokeStyle = 'rgba(10, 14, 26, 0.55)';
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 14; c++) {
    let x = 80 + Math.random() * 352;
    let y = 80 + Math.random() * 352;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 32;
      y += (Math.random() - 0.5) * 32;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Painted twilight/sunset anime sky dome texture with clouds! */
export function createAnimeSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dramatic anime dusk sky (deep indigo top -> azure -> warm amber/peach horizon!)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0b1433');
  grad.addColorStop(0.32, '#1e3a6e');
  grad.addColorStop(0.55, '#4674a8');
  grad.addColorStop(0.72, '#d98a5b');
  grad.addColorStop(0.84, '#f5c28b');
  grad.addColorStop(1.0, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Stylized painted clouds across the horizon band
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 1024;
    const cy = 220 + Math.random() * 155;
    const rx = 40 + Math.random() * 90;
    const ry = 10 + Math.random() * 22;
    const cg = ctx.createRadialGradient(cx, cy - ry * 0.3, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255, 240, 215, 0.52)');
    cg.addColorStop(0.55, 'rgba(180, 145, 165, 0.28)');
    cg.addColorStop(1, 'rgba(30, 58, 110, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
