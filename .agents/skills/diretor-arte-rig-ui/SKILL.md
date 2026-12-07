---
name: diretor-arte-rig-ui
description: >-
  Use esta skill obrigatoriamente ao criar ou editar modelos 3D procedurais
  (Stylized Blocky V3), texturas/rostos faciais, retratos de personagens, rig e
  curvas de animação, cenários, cores, fontes, logo, menus ou HUD para garantir
  a identidade Shonen-Urbana (Guilty Gear Strive / Storm 4) sem aparência de IA.
---

# Diretor de Arte, Rig Anatômico & UI Anti-Slop

Guardião da identidade visual e corporal de **Pelea De Animes**: **80% impacto gráfico shonen/arcade** (*Guilty Gear Strive / JoJo ASBR* no traço preto, contraste e HUD angular + *Naruto Storm 4 / Sparking! Zero* na energia 3D) e **20% humor autoral interno** (*Academia*, *Magalhães*).

## 1. Proibições Absolutas (Zero AI Slop)

- **Proibido na UI/CSS:** fonte `Orbitron`, estética "dashboard cripto/SaaS" (`#0f172a` + `#38bdf8` + `#a855f7` com `backdrop-filter` genérico), dois sistemas tipográficos conflitantes entre Menu e HUD, e caracteres Unicode (`◈`, `▣`, `➤`, `✦`) fingindo ser ícones de habilidade.
- **Proibido nas Cores:** copiar tokens hexadecimais crus da paleta default do Tailwind (`sky-400`, `purple-500`, `emerald-500`, `rose-500`) sem curadoria de valor/contraste.
- **Proibido nos Modelos/Rostos:** deixar personagem novo cair no `else` facial de outro lutador em [textures.ts](../../../src/textures.ts), criar cabeça sem boca/nariz/olhos expressivos, ou misturar partes com contorno preto e partes sem contorno no mesmo boneco.
- **Proibido na Animação:** tronco e pernas presos no mesmo pivô de chão (`y = 0` efeito "pebolim"), curvas `smoothstep` duplamente amortecidas sem *snap* de impacto, *Naruto-run* copiado para todo o elenco e fallback de "braços de zumbi esticados" (`arm.x = -1.65`) em skills/ultimates.
- **Proibido nos Retratos/Idioma:** imagens coladas da web com fundo branco, marcas d'água ou megabytes de peso; textos em inglês/espanhol fora do título oficial **Pelea De Animes**.

## 2. Regras de Modelos 3D (*Stylized Blocky V3*) & Retratos

1. **Sombreamento e Traço Nanquim Uniforme:**
   - Use `toonMat` (gradiente cel-shaded de 4 faixas em [textures.ts](../../../src/textures.ts)) em pele, cabelo e roupas dos modelos procedurais (evitando misturar `MeshStandardMaterial` fosco com `MeshToonMaterial` no mesmo traje).
   - Aplique `addNormalOutline` ([techArt.ts](../../../src/techArt.ts)) de espessura consistente (`0.012–0.020`) nos volumes externos de corpo, membros, cabelo e armas, **excluindo** globos oculares (`eyes.sclera`, `eyes.iris`, `eyes.pupil`) e microdetalhes (`radius < 0.085`) para não criar "óculos pretos" acidentais.
   - Preserve [gojo.glb](../../../public/models/fighters/gojo.glb) como cosmético opcional e o conjunto *Magalhães* em [skins.ts](../../../src/fighters/skins.ts).

2. **Cabeça e Expressões (`buildAnimeHead` + `createFaceDecalTexture`):**
   - Todo lutador *Blocky V3* usa `buildAnimeHead` ([builders.ts](../../../src/fighters/shared/builders.ts)) e declara seu próprio bloco em `createFaceDecalTexture` ([textures.ts](../../../src/textures.ts)), suportando estados `neutral`, `attack` e `hit` quando aplicável.

3. **Pipeline Oficial de Retratos (`public/portraits/`):**
   - Gere retratos `512×512` em `.webp` (<`50 KB`) renderizando os próprios rigs *Blocky V3* em pose de busto `3/4`, luz de recorte colorida, fundo gráfico diagonal com *halftone* e moldura nanquim, referenciados em [portraits.ts](../../../src/ui/portraits.ts) exclusivamente via `import.meta.env.BASE_URL`.

## 3. Regras de Rig Anatômico & Animação ([models.ts](../../../src/fighters/models.ts), [comboPose.ts](../../../src/fighters/comboPose.ts))

1. **Hierarquia Corporal:** separe `hips` (quadril + pernas) de `torso` (peito + ombros + cabeça) com compensação de tornozelo para que rotações de ataque (`pitch`/`twist`) não arrastem as pernas no ar.
2. **Graus de Liberdade e Timing:** suporte yaw horizontal nos ombros (`rotation.y`) e pose de cabeça (`head`); use entrada explosiva para o frame ativo (`at = 0`) + *hold frames* curtos no impacto em vez de `smoothstep` uniforme em todos os segmentos.
3. **Personalidade Corporal:** cada lutador deve ter *idle*, caminhada e *dash* próprios coerentes com sua fantasia, além de guarda com antebraços realmente cruzados.

## 4. Regras de UI / HUD ([index.html](../../../index.html), [style.css](../../../src/style.css), [combatHud.css](../../../src/ui/combatHud.css))

1. **Design System Único:** Tela Título, Seleção, HUD de Luta, Cut-in e KO compartilham a mesma família tipográfica de impacto (sem `Orbitron`), cortes angulares estilo *Guilty Gear / Storm*, bordas pretas sólidas (`2px–4px`), sombras duras (`box-shadow` sem blur difuso SaaS) e ícones vetoriais SVG próprios nos slots de skills.
2. **Integridade de Seletores:** preserve IDs e atributos `aria-*` consumidos por `src/main.ts`, `src/game.ts` e `tests/multiverse.browser.mjs`.

## 5. Validação Visual e Técnica
- Sempre inspecione visualmente capturas reais (via rota `?study=` ou Playwright headless) além de rodar `npm run build` e `npm test` — nunca aprove mudanças visuais ou de pose às cegas apenas porque o TypeScript compilou.
