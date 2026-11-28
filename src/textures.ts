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
  cachedToonGradient = tex;
  return tex;
}

/** Procedural anime face CanvasTexture wrapped on head sphere */
export function createFaceTexture(id: FighterId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base skin tone
  const skin = id === 'whitebeard' ? '#eab692' : id === 'gojo' ? '#fae0cf' : '#f4c5a3';
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheek & chin shading
  const grad = ctx.createLinearGradient(0, 140, 0, 256);
  grad.addColorStop(0, 'rgba(180,90,60,0)');
  grad.addColorStop(1, 'rgba(120,55,40,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 140, 256, 116);

  // Face center on Three.js SphereGeometry (+Z faces U = 0.25 -> x = 64 or rotated so U = 0.5 -> x = 128)
  const cx = 128;
  const eyeY = 126;

  if (id === 'gojo') {
    // Cool anime eyes (visible when blindfold is hidden in Awakening!)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 38, eyeY - 12, 26, 4);
    ctx.fillRect(cx + 12, eyeY - 12, 26, 4);

    // Bright Six Eyes irises
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 36, eyeY - 6, 22, 13);
    ctx.fillRect(cx + 14, eyeY - 6, 22, 13);

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx - 25, eyeY, 6, 0, Math.PI * 2);
    ctx.arc(cx + 25, eyeY, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(cx - 24, eyeY - 1, 2.5, 0, Math.PI * 2);
    ctx.arc(cx + 26, eyeY - 1, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Confident smirk
    ctx.strokeStyle = '#6b3a2c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 12, eyeY + 34);
    ctx.quadraticCurveTo(cx + 2, eyeY + 42, cx + 16, eyeY + 30);
    ctx.stroke();
  } else if (id === 'whitebeard') {
    // Fierce Yonko brows + intense eyes
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(cx - 44, eyeY - 18);
    ctx.lineTo(cx - 8, eyeY - 8);
    ctx.lineTo(cx - 10, eyeY - 2);
    ctx.lineTo(cx - 44, eyeY - 10);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 44, eyeY - 18);
    ctx.lineTo(cx + 8, eyeY - 8);
    ctx.lineTo(cx + 10, eyeY - 2);
    ctx.lineTo(cx + 44, eyeY - 10);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 36, eyeY - 4, 22, 10);
    ctx.fillRect(cx + 14, eyeY - 4, 22, 10);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx - 24, eyeY + 1, 4.5, 0, Math.PI * 2);
    ctx.arc(cx + 24, eyeY + 1, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Stern Yonko battle grin
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(cx - 18, eyeY + 34, 36, 11);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 16, eyeY + 35, 32, 4);
  } else {
    // Simon: determined anime eyebrows & fiery eyes
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(cx - 38, eyeY - 15, 24, 5);
    ctx.fillRect(cx + 14, eyeY - 15, 24, 5);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 36, eyeY - 7, 22, 14);
    ctx.fillRect(cx + 14, eyeY - 7, 22, 14);
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(cx - 25, eyeY, 5.5, 0, Math.PI * 2);
    ctx.arc(cx + 25, eyeY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Bold heroic shout/grin
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 34, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 11, eyeY + 29, 22, 4);
  }

  // Subtle nose line
  ctx.strokeStyle = 'rgba(120,65,45,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, eyeY + 10);
  ctx.lineTo(cx - 3, eyeY + 20);
  ctx.lineTo(cx + 2, eyeY + 21);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
