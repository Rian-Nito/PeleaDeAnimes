import * as THREE from 'three';
import { FighterId } from '../types';
import { FIGHTER_CONFIGS } from '../fighters/configs';
import { buildFighterRig, FighterRig } from '../fighters/models';
import { animateWhitebeardRig, FighterAnimContext } from '../fighters/whitebeard/animation';
import { buildArena } from '../rendering/arena';
import { VfxManager } from '../rendering/vfx';
import { createAnimeComposer } from '../rendering/techArt';

export type PreviewPose =
  | 'neutral'
  | 'idle'
  | 'attack'
  | 'hit3'
  | 'finisher'
  | 'block'
  | 'airshatter'
  | 'seaquake'
  | 'ultimate';
export type PreviewVfx = 'quake' | 'purple' | 'tsunami' | 'haki' | 'blackflash' | 'gigadrill' | 'domain';

type PreviewPoseRig = Pick<FighterRig, 'body' | 'leftArm' | 'leftForearm' | 'rightArm' |
  'rightForearm' | 'leftLeg' | 'leftShin' | 'rightLeg' | 'rightShin'>;

export function applyHumanoidPreviewPose(rig: PreviewPoseRig, pose: PreviewPose) {
  const { body, leftArm, leftForearm, rightArm, rightForearm, leftLeg, leftShin, rightLeg, rightShin } = rig;
  body.position.y = 0;
  for (const pivot of [body, leftArm, leftForearm, rightArm, rightForearm, leftLeg, leftShin, rightLeg, rightShin]) {
    pivot.rotation.set(0, 0, 0);
  }
  if (pose === 'idle') {
    body.position.y = -0.08;
    body.rotation.set(0.06, 0.28, 0);
    leftLeg.rotation.x = -0.32;
    leftShin.rotation.x = 0.56;
    rightLeg.rotation.x = 0.28;
    rightShin.rotation.x = 0.42;
    leftArm.rotation.x = -0.48;
    leftForearm.rotation.x = -1.25;
    rightArm.rotation.x = -0.32;
    rightForearm.rotation.x = -1.05;
  } else if (pose === 'attack') {
    body.position.y = -0.1;
    body.rotation.set(0.32, 0.72, 0);
    rightArm.rotation.x = -1.5;
    rightForearm.rotation.x = -0.22;
    leftArm.rotation.x = -0.9;
    leftForearm.rotation.x = -1.1;
    leftLeg.rotation.x = -0.45;
    leftShin.rotation.x = 0.68;
    rightLeg.rotation.x = 0.45;
    rightShin.rotation.x = 0.35;
  } else if (pose === 'block') {
    body.position.y = -0.14;
    body.rotation.set(-0.08, 0.25, 0);
    leftArm.rotation.x = -1.15;
    rightArm.rotation.x = -1.15;
    leftForearm.rotation.x = -1.45;
    rightForearm.rotation.x = -1.45;
    leftLeg.rotation.x = -0.45;
    leftShin.rotation.x = 0.85;
    rightLeg.rotation.x = 0.35;
    rightShin.rotation.x = 0.65;
  }
}

export function applyPreviewPose(rig: FighterRig, id: FighterId, pose: PreviewPose, awakened = false) {
  if (id === 'whitebeard') {
    const ctx: FighterAnimContext = {
      state:
        pose === 'attack' || pose === 'hit3' || pose === 'finisher'
          ? 'attack'
          : pose === 'block'
            ? 'block'
            : pose === 'airshatter' || pose === 'seaquake'
              ? 'skill'
              : pose === 'ultimate'
                ? 'ultimate'
                : 'idle',
      elapsed: 1.2,
      awakened,
      comboStep: pose === 'hit3' ? 3 : pose === 'finisher' ? 4 : 1,
      comboRoute: pose === 'finisher' ? 'down' : 'neutral',
      attackElapsed: pose === 'hit3' ? 0.52 : pose === 'finisher' ? 0.72 : 0.52,
      attackStartup: pose === 'finisher' ? 0.5 : 0.34,
      attackDuration: pose === 'finisher' ? 1.0 : 0.72,
      activeSkillId: pose === 'airshatter' ? 'air_shatter' : pose === 'seaquake' ? 'seaquake' : 'gura_orb',
      skillElapsed: pose === 'ultimate' ? 0.65 : 0.58,
      skillStartup: 0.46,
      bisentoSpinning: false,
      bisentoQuakeStage2: false,
    };
    for (let i = 0; i < 45; i++) {
      animateWhitebeardRig(rig, ctx, 0.04);
    }
    return;
  }
  applyHumanoidPreviewPose(rig, pose);
}

export function runModelPreview(canvas: HTMLCanvasElement, modelId: FighterId, pose: PreviewPose, awakened = false) {
  document.getElementById('menu-overlay')?.classList.add('hidden');
  document.getElementById('hud')?.classList.add('hidden');
  document.getElementById('ko-overlay')?.classList.add('hidden');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2d3342);

  // Neutral studio 3-point lighting
  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 1.0));
  const key = new THREE.DirectionalLight(0xfff7ed, 2.0);
  key.position.set(6, 10, 8);
  key.castShadow = true;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.9);
  rim.position.set(-7, 6, -6);
  scene.add(rim);

  // Neutral turntable pedestal
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.9, 0.2, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.7 })
  );
  ped.position.y = -0.1;
  ped.receiveShadow = true;
  scene.add(ped);

  const cfg = FIGHTER_CONFIGS[modelId] ?? FIGHTER_CONFIGS.gojo;
  const rig = buildFighterRig(cfg.id, cfg.scale);
  rig.setAwakened(awakened);
  applyPreviewPose(rig, cfg.id, pose, awakened);
  rig.updateVisuals(0.016, 1.0, awakened);
  scene.add(rig.root);

  // Overlay labels for the 4 angles + draw call count
  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;pointer-events:none;font-family:"Chakra Petch",sans-serif;color:#f5f2ea;z-index:50;';
  const angles = [
    { label: 'FRENTE', yaw: 0, left: 0, top: 0 },
    { label: '3/4', yaw: Math.PI * 0.25, left: 50, top: 0 },
    { label: 'PERFIL', yaw: Math.PI * 0.5, left: 0, top: 50 },
    { label: 'COSTAS', yaw: Math.PI, left: 50, top: 50 },
  ];
  angles.forEach((a) => {
    const tag = document.createElement('div');
    tag.textContent = `${cfg.name} • ${pose.toUpperCase()} • ${a.label}`;
    tag.style.cssText = `position:fixed;left:${a.left + 1.5}%;top:${a.top + 2}%;background:rgba(15,23,42,0.75);padding:4px 10px;border-radius:4px;font-size:12px;border:1px solid #475569;`;
    overlay.appendChild(tag);
  });
  const statsTag = document.createElement('div');
  statsTag.id = 'preview-stats';
  statsTag.style.cssText =
    'position:fixed;right:14px;bottom:12px;background:rgba(15,23,42,0.85);padding:6px 12px;border-radius:6px;font-size:12px;color:#38bdf8;border:1px solid #38bdf8;';
  overlay.appendChild(statsTag);
  document.body.appendChild(overlay);

  const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const camDist = cfg.scale * 5.0;
  const targetY = cfg.scale * 1.42;

  const render4Angles = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const hw = Math.floor(w / 2);
    const hh = Math.floor(h / 2);
    cam.aspect = hw / hh;
    cam.updateProjectionMatrix();

    let singleViewCalls = 0;
    const viewports = [
      { x: 0, y: hh, yaw: 0 },               // Top-Left: Frente
      { x: hw, y: hh, yaw: Math.PI * 0.25 }, // Top-Right: 3/4
      { x: 0, y: 0, yaw: Math.PI * 0.5 },    // Bottom-Left: Perfil
      { x: hw, y: 0, yaw: Math.PI },         // Bottom-Right: Costas
    ];

    for (let i = 0; i < viewports.length; i++) {
      const vp = viewports[i];
      cam.position.set(Math.sin(vp.yaw) * camDist, targetY + 0.35 * cfg.scale, Math.cos(vp.yaw) * camDist);
      cam.lookAt(0, targetY, 0);
      renderer.setViewport(vp.x, vp.y, hw, hh);
      renderer.setScissor(vp.x, vp.y, hw, hh);
      renderer.info.reset();
      renderer.render(scene, cam);
      if (i === 0) singleViewCalls = renderer.info.render.calls;
    }

    statsTag.textContent = `Draw Calls / View: ${singleViewCalls} | Triangles: ${renderer.info.render.triangles}`;
  };

  render4Angles();
  (window as unknown as { __PREVIEW_READY?: boolean }).__PREVIEW_READY = true;
}

export function runVfxPreview(canvas: HTMLCanvasElement, vfxName: PreviewVfx) {
  document.getElementById('menu-overlay')?.classList.add('hidden');
  document.getElementById('hud')?.classList.add('hidden');
  document.getElementById('ko-overlay')?.classList.add('hidden');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 260);
  camera.position.set(0, 6.5, 16.5);
  camera.lookAt(0, 2.2, 0);

  buildArena(scene);
  const postFx = createAnimeComposer(renderer, scene, camera);
  const vfx = new VfxManager(scene);

  // Place fighter reference on the arena
  const fighterId: FighterId =
    vfxName === 'quake' || vfxName === 'tsunami' || vfxName === 'haki'
      ? 'whitebeard'
      : vfxName === 'gigadrill'
        ? 'simon'
        : 'gojo';
  const cfg = FIGHTER_CONFIGS[fighterId];
  const rig = buildFighterRig(cfg.id, cfg.scale);
  rig.root.position.set(-4.5, 0, 1.5);
  rig.root.rotation.y = Math.PI * 0.4;
  rig.setAwakened(true);
  scene.add(rig.root);

  const center = new THREE.Vector3(1.5, 2.2, 0);
  const groundCenter = new THREE.Vector3(1.5, 0, 0);

  // Trigger selected VFX and advance it to peak visual frame!
  let simTime = 0.25;
  if (vfxName === 'quake') {
    vfx.spawnQuakeCrack(center, 5.2);
    vfx.spawnShockwave(groundCenter, 0xbae6fd, 12, 0.65);
    simTime = 0.14;
  } else if (vfxName === 'purple') {
    vfx.spawnHollowPurpleExplosion(center);
    simTime = 0.26;
  } else if (vfxName === 'tsunami') {
    vfx.spawnTwinTsunamis(groundCenter, 22);
    camera.position.set(16, 8.5, 18);
    camera.lookAt(1.5, 3.2, 0);
    simTime = 0.65;
  } else if (vfxName === 'haki') {
    vfx.spawnConquerorHaki(groundCenter, 14);
    simTime = 0.2;
  } else if (vfxName === 'blackflash') {
    vfx.spawnBlackFlashRays(center);
    simTime = 0.12;
  } else if (vfxName === 'gigadrill') {
    vfx.spawnGigaDrill(new THREE.Vector3(-4, 9, -2), new THREE.Vector3(3, 1.6, 1));
    vfx.spawnShockwave(groundCenter, 0x10b981, 14, 0.9);
    camera.position.set(10, 7.5, 17);
    camera.lookAt(0, 4.0, 0);
    simTime = 0.7;
  } else if (vfxName === 'domain') {
    vfx.spawnUnlimitedVoid(new THREE.Vector3(0, 0, 0), 5.0);
    camera.position.set(0, 5.5, 16);
    camera.lookAt(0, 2.8, 0);
    simTime = 0.6;
  }

  // Step simulation cleanly to peak spectacle moment
  const step = 1 / 60;
  for (let t = 0; t < simTime; t += step) {
    rig.updateVisuals(step, t, true);
    vfx.update(step);
  }

  // Label badge
  const tag = document.createElement('div');
  tag.textContent = `VFX PREVIEW • ${vfxName.toUpperCase()} (Bloom + SMAA)`;
  tag.style.cssText =
    'position:fixed;left:18px;top:16px;background:rgba(12,14,20,0.92);color:#f5f2ea;padding:6px 14px;border-radius:0;font-family:"Chakra Petch",sans-serif;font-size:13px;border:2px solid #facc15;box-shadow:3px 3px 0 #090b10;z-index:50;';
  document.body.appendChild(tag);

  postFx.composer.render();
  (window as unknown as { __PREVIEW_READY?: boolean }).__PREVIEW_READY = true;
}
