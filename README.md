# guigo-voxel-creature-creator

Criador de criaturas voxel não humanoides (quadrúpedes, dragões, serpentes, polvos, aves) para Three.js, sobre
[guigo-voxel-rig](https://github.com/guigospace/guigo-voxel-rig) e
[guigo-voxel-engine](https://github.com/guigospace/guigo-voxel-engine). Não depende do criador de personagens.

![Quadrúpede básico: frente, lado, 3/4, Idle e Walk](previas/base/quadrupede.png)

Por enquanto há um tipo, `quadruped` (básico, com Idle e Walk), que prova a base. Os outros tipos e as animações
completas ainda virão.

## Instalação

three (0.170 a 0.187), o motor e o rig são `peerDependencies`: o projeto fica com uma única cópia de cada. Enquanto o rig
e este pacote não estão no GitHub, use os repositórios locais:

```json
"dependencies": {
  "three": "0.187.0",
  "guigo-voxel-engine": "github:guigospace/guigo-voxel-engine#v0.3.0",
  "guigo-voxel-rig": "git+file:///C:/Users/guilh/Projetos/guigo-voxel-rig#v0.2.0",
  "guigo-voxel-creature-creator": "git+file:///C:/Users/guilh/Projetos/guigo-voxel-creature-creator"
}
```

O criador de personagens atual pede o rig `^0.1.0`; para usar os dois no mesmo projeto, ele precisa antes aceitar o
`^0.2.0` (a 0.2.0 só acrescenta: os testes dele passam com ela).

## Uso

```js
import * as THREE from 'three';
import { createCreature } from 'guigo-voxel-creature-creator';

const c = createCreature('quadruped', { build: 'heavy', legs: 14, tail: 6, fur: '6B4423' }, { cache: true });
cena.add(c.group);
const mixer = new THREE.AnimationMixer(c.group);
mixer.clipAction(c.clips.Walk).play();

c.setPart('tail', { tail: 2 }, { mixer });      // troca sem recriar; a animação segue
c.updateConfig({ fur: '2B2B33', legs: 9 }, { mixer });
JSON.stringify(c.config);                        // salve; recrie com createCreature(cfg.type, cfg)
c.dispose();
```

| função | |
|---|---|
| `createCreature(type, cfg, { bake, cache, warnings })` | cria uma criatura. `cache: true` divide geometrias e clipes; `bake: 0.04` grava a variação de cor (para GLB) |
| `createCreatureLOD(type, cfg, { distances, factors, … })` | com níveis de detalhe: chame `c.lod.update(camera)`. Cada nível reduzido é uma malha só (no `quadruped`, 1 desenho em vez de 16); num corpo feito de caixas, o nível ½ não tem menos triângulos |
| `normalizeCreature(type, cfg, warnings?)` | completa e corrige uma configuração |
| `registerCreatureType(id, rigDef)` | registra um tipo (definição de `defineRig`, do rig) |
| `CREATURE_TYPES`, `creatureType(id)` | rigs registrados: `fields`, `groups`, `groupLabels`, `palettes`, `defaults` montam a interface |

A criatura tem o formato do personagem humanoide: `group`, `clips`, `config`, `measurements`, `heightMeters`, `sockets`,
`setPart`, `updateConfig`, `addClip`, `removeClip`, `hasClip`, `cache`, `dispose`, e mais `collision` (as regras para
`validateAnimation(c, clip, { rules: c.collision })`, do rig).

### `quadruped`

| grupo | campos |
|---|---|
| `body` | `build` (`slim`, `medium`, `heavy`), `body` (16–36, de 2 em 2), `legs` (6–24), `fur`, `belly` |
| `head` | `neck` (2–6 segmentos), `ears`, `eyes` |
| `tail` | `tail` (0–10 segmentos) |

Ossos: `Corpo` > `Pescoco1…N` > `Cabeca`; `Corpo` > `Cauda1…N`; `Corpo` > `PataDF` > `CanelaDF` (D/E = direita/esquerda,
F/T = frente/trás). Encaixes: `boca` (`mouth`), `costas` (`back`) e `cauda` (`tail`, na ponta).

## Armas

Pede o `guigo-voxel-rig` 0.3.0, que traz as armas básicas. O combate é do jogo: o pacote prende a arma e anima.

```js
const c = createCreature('quadruped', { ...QUADRUPED_PRESETS.dog, weapons: { boca: { id: 'sword1H', color1: 'C8CED6' } } });
equipWeapons(c, { boca: 'dagger', costas: 'bow' }, { mixer });   // troca em jogo; null desarma; a animação continua
c.clips.Attack.userData.impact;                                   // instante do contato, em segundos
```

| encaixe | criaturas | aceita | ataque |
|---|---|---|---|
| `boca` | quadrúpede, dragão, serpente, ave | `sword1H` `sword2H` `axe2H` `spear` `staff` `dagger` `wand` | `Attack`: corte lateral |
| `cauda` | quadrúpede, dragão, serpente | os mesmos | `TailAttack` (dragão; na serpente, só armada). O quadrúpede só segura |
| `tentaculo1…N` | polvo | os mesmos e `shield` | `Attack`: os armados da frente, aos pares (`userData.impacts`) |
| `garraD`, `garraE` | ave | `sword1H` `dagger` `wand` | `ClawAttack` |
| `costas` | quadrúpede, dragão, ave | todos os dez | nenhum: arma guardada |

As armas vão no JSON (`c.config.weapons`). Um id desconhecido vira a básica do arquétipo salvo, ou o encaixe fica vazio,
com aviso. Armas do jogo (`registerWeapon`, do rig) usam as poses e os golpes do arquétipo; um arquétipo novo entra com
`setArchetypePose(id, 'mouth', …)`. `weaponsForSocket('mouth')` lista as que servem.

**Colisão**: cada arma é o grupo `arma_<encaixe>`, medido contra a cabeça, o tronco e o chão com a margem de até 1 voxel em
quadros isolados (`validateAnimation(c, clip, { rules: c.collision }).weapons`). O jogo acrescenta pares, de novo depois
de cada troca: `c.collision.registerPair('arma_boca', 'patasFrente', undefined, { weapon: true })`.

Exemplo: [exemplos/cachorro-com-espada.html](exemplos/cachorro-com-espada.html). Prévias: `node ferramentas/previa-armas.mjs`.

![Criaturas armadas em repouso](previas/armas/repouso.png)

## Um tipo novo

Um tipo é uma definição de esqueleto do rig (veja "Esqueleto declarado por dados" no README dele). No pacote, cada tipo
é um arquivo de `src/types/`, registrado em `src/types/builtin.js` e com os seus casos em `testes/animacoes.mjs`;
[`quadruped.js`](src/types/quadruped.js) é o modelo. Um jogo registra os seus do mesmo jeito:

```js
import { chainPose } from 'guigo-voxel-rig';
import { registerCreatureType, createCreature } from 'guigo-voxel-creature-creator';

registerCreatureType('minhoca', {
  id: 'minhoca', name: 'Minhoca',
  fields: { n: { type: 'number', label: 'Segmentos', default: 6, min: 2, max: 20 }, skin: { type: 'color', label: 'Pele', default: 'D88A8A' } },
  bones: [
    { name: 'Cabeca', pivot: [0, 0, 0], draw: (v, { colors }) => v.box(-1, 0, 0, 1, 2, 3, colors.skin) },
    { chain: 'Corpo', parent: 'Cabeca', count: ({ cfg }) => cfg.n, pivot: [0, 0, 0], step: [0, 0, -2],
      draw: (v, { colors }) => v.box(-1, 0, -2, 1, 2, 0, colors.skin) },
  ],
  clips: [{ name: 'base', create: ({ clip, chains }) => ({
    Walk: clip('Walk', 1, [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, p: chainPose(chains.Corpo, (_, i) => [0, 12 * Math.sin(2 * Math.PI * t - i), 0]) }))),
  }) }],
});
const m = createCreature('minhoca', { n: 9 });
```

Clipes novos para um tipo que já existe: `CREATURE_TYPES.quadruped.clips.register(fábrica, { name, priority, when })`.

Juntas sem faces piscando: uma malha que entra em outra não pode ter laterais no mesmo plano dela. Os truques do
`quadruped`: pivô em meio voxel para uma peça de largura ímpar dentro de uma par, e 1 mm de desencontro entre os
segmentos de uma cadeia (que se sobrepõem ao dobrar). `findCoplanarFaces(c)`, do rig, acha as que sobrarem.

Convenções: 1 voxel = 2,5 cm; X direita, Y cima, a criatura olha para +Z (o lado direito é -X); a origem de cada parte é
o pivô do osso e os voxels têm coordenadas inteiras. Código e API em inglês; nomes de ossos, comentários e textos de
interface em português.

## Desenvolvimento

```
npm install
npm run testar      # API (criaturas.mjs) e clipes de cada tipo (animacoes.mjs)
npm run tipos       # gera tipos/
npm run testar:ts   # consumo em TypeScript, com o rig e o motor
npm run previa      # previas/base/quadrupede.png (opções no começo de ferramentas/previa.mjs)
```

Licença: ainda não definida (`UNLICENSED`).
