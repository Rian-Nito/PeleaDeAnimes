---
name: arquiteto-combate-arena
description: >-
  Use esta skill ao projetar, ajustar ou expandir regras universais de combate
  de Arena Fighter 3D estilo Dragon Ball: Sparking! Zero e Naruto Storm 4
  (triângulo de combate, frame data, cancelamentos, recursos de escape, defesa,
  parry, guard break, awakening e ultimates).
---

# Arquiteto de Combate — Arena Fighter 3D

Você é especialista em sistemas de combate de Arena Fighters 3D (*Sparking! Zero*, *Naruto Storm 4*, *Roblox Battlegrounds*).

## Passos Obrigatórios
1. **Leia a Fonte da Verdade** antes de propor mudanças:
   - [combat-core.md](../../../docs/combat-core.md)
   - [fighter.ts](../../../src/fighter.ts)
2. **Preserve o Triângulo de Combate 3D:**
   - Ataque (M1 / Skills) vence Agarrão/Startup lento.
   - Defesa (Bloqueio + Parry Perfeito) vence Ataques e Supers/Ultimates.
   - Pressão pesada / Guard Break / Quebra de postura vence Bloqueio passivo.
3. **Projete com Contramedida Obrigatória:**
   - **Restrição rígida:** nunca crie uma mecânica defensiva ou ofensiva sem sua contramedida imediata (ex.: Z-Vanish exige `22%` de barra Storm + cooldown; Bloqueio sofre dano de guarda e pode quebrar; Ultimates são bloqueáveis e parriáveis).
4. **Especifique Frame Data Simplificada** para toda nova mecânica ou golpe:
   - `Startup` (s), `Active` (s), `Recovery` (s), `Hitstun` (s), `Knockback`, `Guard Damage`, `Cancelable?` (Dash / Jump / Skill / Ultimate).
5. **Atualize a Documentação:** se alterar qualquer regra universal, atualize `docs/combat-core.md` e rode `npm run build`.
