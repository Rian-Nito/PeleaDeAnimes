import { sound } from '../engine/audio';
import { FIGHTER_CONFIGS } from '../fighters/configs';
import { GEAR_SLOT_LABELS, RARITY_LABELS } from '../cosmetics/multiverseCatalog';
import { BOX_IDS, LOOT_RARITIES, LOOT_TABLES, MULTIVERSE_REWARDS } from '../cosmetics/multiverseLoot';
import type { BoxId } from '../cosmetics/multiverseLoot';
import {
  acknowledgeLoot, getGearById, grantCosmeticRewards, openMultiverseBox,
  resetMultiverseForDevelopment, saveProgression, transactProgression,
} from '../engine/progression';
import type { PlayerProgression } from '../engine/progression';
import type { GearItem } from '../types';

function create<K extends keyof HTMLElementTagNameMap>(tag: K, label = '', className = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = label;
  return element;
}

function button(label: string, action: () => void, className = '') {
  const element = create('button', label, className);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}

export function bindMultiverseRewards(progression: PlayerProgression, changed: () => void,
  inspect: (item: GearItem, awakened: boolean) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#mv-rewards')!;
  let boxId: BoxId = 'bronze';
  let revealTimer: number | undefined;
  let busy = false;

  async function commit(action: (save: PlayerProgression) => void, success: () => void) {
    if (busy) return;
    busy = true;
    try {
      await transactProgression(progression, action);
      changed();
      if (dialog.open) success();
    } catch (error) {
      dialog.querySelector('.mv-reward-status')!.textContent =
        error instanceof Error ? error.message : 'Não foi possível salvar a recompensa.';
    } finally {
      busy = false;
    }
  }

  function render(receipt = progression.multiverse.receipt, animate = false) {
    window.clearTimeout(revealTimer);
    dialog.replaceChildren();
    const header = create('header', '', 'mv-reward-header');
    const title = create('h2', 'Caixas do Multiverso');
    title.id = 'mv-rewards-title';
    header.append(title, button('Fechar', () => dialog.close()));
    dialog.append(header);

    if (receipt) {
      const rarity = [...LOOT_RARITIES].reverse().find((rank) =>
        receipt.rewards.some((reward) => reward.rarity === rank)
      ) ?? 'common';
      const stage = create('div', '', `mv-crate-stage rarity-${rarity}`);
      stage.setAttribute('aria-hidden', 'true');
      const crate = create('div', '', 'mv-crate');
      crate.append(create('i', '', 'mv-crate-face'), create('i', '', 'mv-crate-side'), create('i', '', 'mv-crate-lid'));
      stage.append(crate);
      for (let i = 0; i < 12; i++) {
        const spark = create('i', '', 'mv-crate-spark');
        spark.style.setProperty('--turn', `${i * 30}deg`);
        stage.append(spark);
      }
      const results = create('div', '', 'mv-loot-results');
      const footer = create('div', '', 'mv-row');
      const skip = button('Pular animação', () => showResults(true));
      const done = button('Recolher', () => void commit((save) => acknowledgeLoot(save, receipt.id), () => render()));
      const label = create('p', LOOT_TABLES[receipt.boxId].name, 'mv-box-label');
      label.setAttribute('aria-live', 'polite');
      footer.append(skip, done);
      dialog.append(stage, label, results, footer);

      for (const reward of receipt.rewards) {
        const item = getGearById(reward.itemId ?? null);
        const card = create('article', '', `mv-loot-item rarity-${reward.rarity}`);
        const fighterName = item?.fighterId === 'universal' ? 'Universal' : item ? FIGHTER_CONFIGS[item.fighterId].name : '';
        card.append(create('span', RARITY_LABELS[reward.rarity], 'mv-loot-rarity'));
        card.append(create('strong', item?.name ?? 'Créditos de coleção'));
        if (item) card.append(create('span', `${fighterName} · ${GEAR_SLOT_LABELS[item.slot]}`));
        card.append(create('span', reward.credits > 0 ? `Convertido em +${reward.credits} créditos` : 'Novo na coleção'));
        if (item) {
          const preview = (awakened: boolean) => {
            dialog.close();
            inspect(item, awakened);
          };
          card.append(button('Ver no modelo', () => preview(false)), button('Ver no Despertar', () => preview(true)));
        }
        results.append(card);
      }

      function showResults(play: boolean) {
        window.clearTimeout(revealTimer);
        stage.classList.remove('revealing');
        stage.classList.add('opened');
        results.hidden = false;
        skip.hidden = true;
        done.hidden = false;
        label.textContent = `${LOOT_TABLES[receipt!.boxId].name} · ${receipt!.rewards.length} recompensas`;
        if (play) sound.revealReward(rarity === 'mythic' ? 'legendary' : rarity === 'epic' ? 'epic' : 'standard');
      }
      if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        results.hidden = true;
        done.hidden = true;
        stage.classList.add('revealing');
        revealTimer = window.setTimeout(() => showResults(true), rarity === 'mythic' ? 1000 : rarity === 'epic' ? 800 : 620);
      } else {
        showResults(animate);
      }
    } else {
      const boxPicker = create('select');
      boxPicker.setAttribute('aria-label', 'Tipo de caixa');
      for (const id of BOX_IDS) {
        const option = create('option', `${LOOT_TABLES[id].name} · ${progression.multiverse.boxes[id] ?? 0} disponíveis`);
        option.value = id;
        boxPicker.append(option);
      }
      boxPicker.value = boxId;
      boxPicker.addEventListener('change', () => { boxId = boxPicker.value as BoxId; render(); });
      const table = LOOT_TABLES[boxId];
      const open = button('Abrir caixa', () => void commit(
        (save) => { openMultiverseBox(boxId, save); },
        () => render(progression.multiverse.receipt, true),
      ), 'mv-open');
      open.disabled = !progression.multiverse.boxes[boxId];
      const pick = create('div', '', 'mv-row');
      pick.append(boxPicker, open);
      const odds = create('dl', '', 'mv-loot-odds');
      LOOT_RARITIES.forEach((rank, i) => {
        const entry = create('div', '', `rarity-${rank}`);
        entry.append(create('dt', RARITY_LABELS[rank]), create('dd', `${table.weights[i]}%`));
        odds.append(entry);
      });
      dialog.append(pick, create('p', `${table.count} recompensas por caixa · ${progression.multiverse.credits} créditos de coleção`), odds);
      if (table.guarantee) {
        const min = LOOT_RARITIES.indexOf(table.guarantee);
        const total = table.weights.slice(min).reduce((sum, weight) => sum + weight, 0);
        const guarantee = LOOT_RARITIES.slice(min).map((rank, i) =>
          `${RARITY_LABELS[rank]} ${(table.weights[min + i] * 100 / total).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
        dialog.append(create('p', `Primeira recompensa garantida · ${guarantee.join(' / ')}. Demais sorteios seguem a tabela.`));
      }
      dialog.append(create('p', 'Conclua expedições no Multiverso para receber caixas. Repetições viram créditos automaticamente.'));
    }

    const status = create('p', '', 'mv-reward-status');
    status.setAttribute('role', 'status');
    dialog.append(status);
    if (import.meta.env.DEV) {
      const debug = create('details', '', 'mv-debug');
      debug.append(create('summary', 'Ferramentas de desenvolvimento'));
      debug.append(
        button('Gerar caixa selecionada', () => void commit((save) => {
          grantCosmeticRewards(save, { box: boxId });
          saveProgression(save, true);
        }, () => render())),
        button('Desbloquear catálogo', () => void commit((save) => {
          grantCosmeticRewards(save, { itemIds: MULTIVERSE_REWARDS.map(item => item.id) });
          saveProgression(save, true);
        }, () => render())),
        button('Zerar coleção de teste', () => void commit(resetMultiverseForDevelopment, () => render())),
      );
      dialog.append(debug);
    }
  }

  dialog.addEventListener('close', () => window.clearTimeout(revealTimer));
  return () => {
    boxId = progression.multiverse.receipt?.boxId ?? BOX_IDS.find((id) => progression.multiverse.boxes[id]) ?? 'bronze';
    render();
    dialog.showModal();
  };
}
