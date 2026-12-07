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

export type FaceExpression = 'neutral' | 'attack' | 'hit';

const cachedFaceExpressions = new Map<string, THREE.CanvasTexture>();

/** High-res 512x512 Anime Face Decal CanvasTexture (transparent background, fitted cleanly onto front face plane!) */
export function createFaceDecalTexture(
  id: FighterId,
  tint: { brows?: number; marks?: number } = {},
  expression: FaceExpression = 'neutral',
): THREE.CanvasTexture {
  const isUntinted = tint.brows === undefined && tint.marks === undefined;
  const cacheKey = isUntinted && expression !== 'neutral' ? `${id}:${expression}` : null;
  if (cacheKey) {
    const cached = cachedFaceExpressions.get(cacheKey);
    if (cached) return cached;
  }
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
  } else if (id === 'sasuke') {
    // Sharp furrowed Uchiha brows
    ctx.fillStyle = color(tint.brows, '#11131a');
    ctx.beginPath();
    ctx.moveTo(cx - 124, eyeY - 46);
    ctx.lineTo(cx - 24, eyeY - 34);
    ctx.lineTo(cx - 28, eyeY - 22);
    ctx.lineTo(cx - 124, eyeY - 34);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 124, eyeY - 46);
    ctx.lineTo(cx + 24, eyeY - 34);
    ctx.lineTo(cx + 28, eyeY - 22);
    ctx.lineTo(cx + 124, eyeY - 34);
    ctx.fill();

    // Crisp upper-lid ink shadows framing the Sharingan
    ctx.strokeStyle = '#11131a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 116, eyeY - 12);
    ctx.quadraticCurveTo(cx - 76, eyeY - 22, cx - 36, eyeY - 8);
    ctx.moveTo(cx + 36, eyeY - 8);
    ctx.quadraticCurveTo(cx + 76, eyeY - 22, cx + 116, eyeY - 12);
    ctx.stroke();

    // Clean angular nose shadow
    ctx.fillStyle = 'rgba(110, 62, 48, 0.52)';
    ctx.beginPath();
    ctx.moveTo(cx, eyeY + 24);
    ctx.lineTo(cx - 8, eyeY + 58);
    ctx.lineTo(cx + 6, eyeY + 60);
    ctx.closePath();
    ctx.fill();

    // Stoic cold Uchiha mouth
    ctx.strokeStyle = '#3f1f1b';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 34, eyeY + 112);
    ctx.quadraticCurveTo(cx, eyeY + 108, cx + 34, eyeY + 112);
    ctx.stroke();

    // Subtle lower-lip shadow
    ctx.strokeStyle = 'rgba(95, 50, 40, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 14, eyeY + 124);
    ctx.lineTo(cx + 14, eyeY + 124);
    ctx.stroke();
  } else if (id === 'gyro') {
    // Bold golden-brown angled JoJo-style eyebrows
    ctx.fillStyle = color(tint.brows, '#6e4219');
    ctx.beginPath();
    ctx.moveTo(cx - 128, eyeY - 50);
    ctx.lineTo(cx - 24, eyeY - 32);
    ctx.lineTo(cx - 28, eyeY - 16);
    ctx.lineTo(cx - 128, eyeY - 34);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 128, eyeY - 50);
    ctx.lineTo(cx + 24, eyeY - 32);
    ctx.lineTo(cx + 28, eyeY - 16);
    ctx.lineTo(cx + 128, eyeY - 34);
    ctx.fill();

    // Crisp upper-lid ink + JoJo cheekbone shadow lines
    ctx.strokeStyle = '#261812';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 114, eyeY - 10);
    ctx.quadraticCurveTo(cx - 74, eyeY - 20, cx - 36, eyeY - 6);
    ctx.moveTo(cx + 36, eyeY - 6);
    ctx.quadraticCurveTo(cx + 74, eyeY - 20, cx + 114, eyeY - 10);
    ctx.stroke();

    ctx.strokeStyle = color(tint.marks, 'rgba(95, 52, 32, 0.58)');
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 108, eyeY + 34);
    ctx.lineTo(cx - 72, eyeY + 56);
    ctx.moveTo(cx + 108, eyeY + 34);
    ctx.lineTo(cx + 72, eyeY + 56);
    ctx.stroke();

    // Strong angular nose bridge
    ctx.fillStyle = 'rgba(118, 66, 44, 0.58)';
    ctx.beginPath();
    ctx.moveTo(cx - 4, eyeY + 12);
    ctx.lineTo(cx - 12, eyeY + 58);
    ctx.lineTo(cx + 10, eyeY + 60);
    ctx.lineTo(cx + 4, eyeY + 12);
    ctx.closePath();
    ctx.fill();

    // Confident Zeppeli smirk with gold-teeth glint
    ctx.fillStyle = '#3b1512';
    ctx.beginPath();
    ctx.moveTo(cx - 46, eyeY + 104);
    ctx.quadraticCurveTo(cx + 4, eyeY + 128, cx + 52, eyeY + 96);
    ctx.quadraticCurveTo(cx + 4, eyeY + 112, cx - 46, eyeY + 104);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(cx - 34, eyeY + 105);
    ctx.quadraticCurveTo(cx + 4, eyeY + 118, cx + 42, eyeY + 99);
    ctx.quadraticCurveTo(cx + 4, eyeY + 109, cx - 34, eyeY + 105);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#3b1c14';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 48, eyeY + 104);
    ctx.quadraticCurveTo(cx + 4, eyeY + 128, cx + 54, eyeY + 96);
    ctx.stroke();

    // Signature Gyro stylized chin & jaw beard patches
    ctx.fillStyle = color(tint.brows, '#6e4219');
    for (const dx of [-58, -26, 0, 26, 58]) {
      const w = dx === 0 ? 18 : 14;
      const h = dx === 0 ? 22 : 18;
      const yOff = Math.abs(dx) > 40 ? 132 : 144;
      ctx.fillRect(cx + dx - w * 0.5, eyeY + yOff, w, h);
    }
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

  // Dynamic combat expression overlays (attack battle shout / hitstun grimace)
  if (expression === 'attack') {
    ctx.clearRect(cx - 64, eyeY + 84, 128, 54);
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 112, 46, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 38, eyeY + 95, 76, 11);
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 5;
    ctx.stroke();
  } else if (expression === 'hit') {
    ctx.clearRect(cx - 64, eyeY + 84, 128, 54);
    // Clenched grimace teeth
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(cx - 46, eyeY + 98, 92, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 44, eyeY + 110);
    ctx.lineTo(cx + 44, eyeY + 110);
    ctx.stroke();
    // Anime impact wince marks (> <) beside eyes
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 122, eyeY - 10);
    ctx.lineTo(cx - 92, eyeY + 6);
    ctx.lineTo(cx - 122, eyeY + 22);
    ctx.moveTo(cx + 122, eyeY - 10);
    ctx.lineTo(cx + 92, eyeY + 6);
    ctx.lineTo(cx + 122, eyeY + 22);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (cacheKey) {
    tex.userData.__sharedAsset = true;
    cachedFaceExpressions.set(cacheKey, tex);
  }
  return tex;
}

/** Legacy wrapper kept for backwards compatibility */
export function createFaceTexture(id: FighterId): THREE.CanvasTexture {
  return createFaceDecalTexture(id);
}

/** Cracked urban concrete/asphalt rooftop battleground texture (Shibuya / Battlegrounds vibe) */
export function createArenaFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Urban weathered asphalt/concrete rooftop base
  const rad = ctx.createRadialGradient(512, 512, 50, 512, 512, 512);
  rad.addColorStop(0, '#363c4a');
  rad.addColorStop(0.58, '#282d39');
  rad.addColorStop(1, '#1a1e28');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Asphalt grit & weathered speckles (deterministic-looking noise)
  for (let i = 0; i < 4200; i++) {
    const x = (i * 197.3) % 1024;
    const y = (i * 353.7) % 1024;
    const s = 1 + (i % 3);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(6,8,14,0.16)';
    ctx.fillRect(x, y, s, s);
  }

  // Concrete expansion slab grid
  ctx.strokeStyle = 'rgba(9, 11, 16, 0.5)';
  ctx.lineWidth = 3;
  for (let p = 64; p < 1024; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  // Painted urban rooftop/crossing lanes (aged off-white crosswalk & center circle)
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 242, 234, 0.24)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(512, 512, 168, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.34)';
  ctx.lineWidth = 8;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.arc(512, 512, 340, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crosswalk stripes along N/S/E/W axes
  ctx.fillStyle = 'rgba(245, 242, 234, 0.16)';
  for (let i = -2; i <= 2; i++) {
    const off = i * 32;
    ctx.fillRect(512 + off - 9, 86, 18, 86);
    ctx.fillRect(512 + off - 9, 852, 18, 86);
    ctx.fillRect(86, 512 + off - 9, 86, 18);
    ctx.fillRect(852, 512 + off - 9, 86, 18);
  }

  // Outer hazard ring right near arena edge
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 14;
  ctx.setLineDash([22, 22]);
  ctx.beginPath();
  ctx.arc(512, 512, 484, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Sharp anime impact cracks
  ctx.strokeStyle = 'rgba(9, 11, 16, 0.72)';
  ctx.lineWidth = 2.6;
  const crackSeeds = [
    [320, 340], [700, 380], [420, 680], [660, 650], [512, 512], [230, 560], [790, 490],
  ];
  for (let c = 0; c < crackSeeds.length; c++) {
    const [sx, sy] = crackSeeds[c];
    for (let branch = 0; branch < 4; branch++) {
      let x = sx;
      let y = sy;
      let ang = (branch * Math.PI) / 2 + c * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        ang += ((s % 2 === 0 ? 1 : -1) * 0.35);
        x += Math.cos(ang) * 26;
        y += Math.sin(ang) * 26;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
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
