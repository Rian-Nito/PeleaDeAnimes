import * as THREE from 'three';
import { buildGojoRig } from './fighters/gojo/model';
import { applyHumanoidPreviewPose, applyPreviewPose, type PreviewPose } from './preview';
import { animatePoseAt } from './fighters/comboPose';
import { FIGHTER_CONFIGS } from './fighters/configs';
import { buildFighterRig } from './fighters/models';
import type { FighterId, FighterSkin } from './types';
import './gojoStudyPreview.css';

const roster: Record<string, { label: string; id: FighterId; skin?: FighterSkin; awakened?: boolean }> = {
  gojo: { label: 'Gojo', id: 'gojo' },
  itadori: { label: 'Itadori', id: 'itadori' },
  sukuna: { label: 'Sukuna', id: 'itadori', awakened: true },
  simon: { label: 'Simon', id: 'simon' },
  whitebeard: { label: 'Barba Branca', id: 'whitebeard' },
  magalhaes: { label: 'Magalhães', id: 'whitebeard', skin: 'magalhaes' },
};

export function runGojoStudyPreview(name: string) {
  const { label: fighterName, id, skin, awakened: startsAwakened } = roster[name];
  const config = FIGHTER_CONFIGS[id];
  const makeRig = (legacy: boolean) => buildFighterRig(id, 1, skin, legacy);
  const variants = [
    { title: 'Antes', rig: makeRig(true) },
    { title: 'Retro Arcade', rig: makeRig(false) },
  ];
  if (id === 'gojo') {
    // V1 is retained alongside the original and the shipping rig for comparison.
    const v1 = buildGojoRig(1, 'arcade');
    variants.splice(1, 0, {
      title: 'Retro Arcade V1',
      rig: {
        ...variants[0].rig,
        ...v1,
        auraGroup: v1.awakening.auraGroup,
        setAwakened: active => v1.awakening.setAwakened(active, false),
        updateVisuals: () => {},
      },
    });
  }
  const attackOptions = config.attackRoutes.neutral.steps.slice(0, 2)
    .map((step, index) => ({ step, value: String(index), title: id === 'gojo' ? ['M1 · Palma', 'M1 · Chute'][index] : `M1 · Golpe ${index + 1}` }))
    .filter(({ step }) => step.poseKeys?.length);
  const attacks = new Map(attackOptions.map(({ value, step }) => [value, step]));
  const page = document.createElement('main');
  page.className = 'gojo-study';
  page.innerHTML = `
    <header>
      <h1>Retro Arcade · ${fighterName}</h1>
      <div class="study-controls">
        <label>Lutador <select id="study-fighter">
          ${Object.entries(roster).map(([key, fighter]) => `<option value="${key}">${fighter.label}</option>`).join('')}
        </select></label>
        <label>Pose <select id="study-pose">
          <option value="neutral">Neutra</option><option value="idle">Guarda</option>
          <option value="block">Bloqueio</option><option value="attack">Ataque</option>
          ${attackOptions.map(({ value, title }) => `<option value="${value}">${title}</option>`).join('')}
        </select></label>
        <label>Ângulo <select id="study-angle">
          <option value="32">¾</option><option value="0">Frente</option>
          <option value="90">Perfil</option><option value="180">Costas</option>
        </select></label>
        <label>Enquadramento <select id="study-frame">
          <option value="full">Corpo inteiro</option><option value="head">Cabeça e gola</option>
        </select></label>
        <label><input id="study-awake" type="checkbox"> Awakening</label>
        <div class="study-motion" hidden>
          <button type="button" id="study-play">Reproduzir</button>
          <label>Fase <input id="study-phase" type="range" min="-1" max="1" step="0.01" value="0"></label>
        </div>
      </div>
    </header>
    <section class="study-grid ${variants.length === 2 ? 'study-grid-pair' : ''}" aria-label="Comparação dos modelos"></section>
  `;
  document.body.replaceChildren(page);

  const grid = page.querySelector('.study-grid')!;
  const models = variants.map(({ title, rig }) => {
    const card = document.createElement('figure');
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 640;
    const label = document.createElement('figcaption');
    label.textContent = title;
    card.append(label, canvas);
    grid.append(card);
    return { rig, canvas, label };
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(512, 640, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x293441);
  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x364252, 0.95));
  const key = new THREE.DirectionalLight(0xfff3e3, 2);
  key.position.set(4, 6, 5);
  const rim = new THREE.DirectionalLight(0x9fceff, 1.2);
  rim.position.set(-4, 3, -5);
  scene.add(key, rim);

  const angle = page.querySelector<HTMLSelectElement>('#study-angle')!;
  const pose = page.querySelector<HTMLSelectElement>('#study-pose')!;
  const frame = page.querySelector<HTMLSelectElement>('#study-frame')!;
  const awakening = page.querySelector<HTMLInputElement>('#study-awake')!;
  awakening.checked = !!startsAwakened;
  const motion = page.querySelector<HTMLElement>('.study-motion')!;
  const play = page.querySelector<HTMLButtonElement>('#study-play')!;
  const phase = page.querySelector<HTMLInputElement>('#study-phase')!;
  const fighter = page.querySelector<HTMLSelectElement>('#study-fighter')!;
  fighter.value = name;
  fighter.addEventListener('change', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('study', fighter.value);
    window.location.href = url.href;
  });
  const camera = new THREE.OrthographicCamera();
  let animationFrame = 0;

  function render() {
    const closeUp = frame.value === 'head';
    const halfHeight = closeUp ? 0.69 : id === 'whitebeard' ? 2.52 : 1.76;
    const targetY = closeUp ? id === 'whitebeard' ? 2.79 : 2.58 : id === 'whitebeard' ? 2.24 : 1.51;
    const yaw = THREE.MathUtils.degToRad(Number(angle.value));
    camera.left = -halfHeight * 0.8;
    camera.right = halfHeight * 0.8;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.position.set(6 * Math.sin(yaw), targetY + 0.62, 6 * Math.cos(yaw));
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
    const keys = attacks.get(pose.value)?.poseKeys;
    for (const { rig, canvas, label } of models) {
      if (keys?.length) animatePoseAt(rig, keys, Number(phase.value), 1);
      else if (pose.value === 'neutral') applyHumanoidPreviewPose(rig, 'neutral');
      else applyPreviewPose(rig, id, pose.value as PreviewPose, awakening.checked);
      rig.setAwakened(awakening.checked);
      // Isolate the model and face change for the studio comparison.
      rig.auraGroup.visible = false;
      scene.add(rig.root);
      renderer.render(scene, camera);
      canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      const { calls, triangles } = renderer.info.render;
      canvas.setAttribute('aria-label', label.textContent ?? '');
      canvas.title = `${calls} chamadas de desenho · ${triangles} triângulos`;
      scene.remove(rig.root);
    }
  }

  function pause() {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    play.textContent = 'Reproduzir';
  }

  pose.addEventListener('change', () => {
    pause();
    motion.hidden = !attacks.has(pose.value);
    phase.value = '0';
  });
  phase.addEventListener('input', () => {
    pause();
    render();
  });
  play.addEventListener('click', () => {
    if (animationFrame) {
      pause();
      return;
    }
    const start = performance.now();
    play.textContent = 'Pausar';
    const tick = (now: number) => {
      phase.value = String(((now - start) % 2200) / 1100 - 1);
      render();
      animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
  });
  page.addEventListener('change', render);
  render();
}
