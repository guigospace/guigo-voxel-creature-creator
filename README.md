# guigo-voxel-creature-creator

Criador de criaturas voxel não humanoides para Three.js, sobre
[guigo-voxel-rig](https://github.com/guigospace/guigo-voxel-rig) e
[guigo-voxel-engine](https://github.com/guigospace/guigo-voxel-engine). Cinco tipos prontos, cada um com predefinições
e todas as animações: **quadrúpede** (do cachorro ao cavalo), **dragão** (do filhote ao grande, com ou sem asas),
**ave**, **serpente** e **polvo**. Um jogo registra os seus próprios tipos. Não depende do criador de personagens, mas
as criaturas têm o mesmo formato e funcionam ao lado dele (veja "Junto com o criador de personagens").

![O criador de criaturas](previas/pagina/quadrupede.png)

## Criador visual

`app/criaturas.html` é a página do criador. Abre direto do disco (duplo clique, sem servidor; o Three.js 0.187 vem do
CDN, então precisa de internet na primeira vez):

- **Tipo e predefinições:** botões dos tipos e uma galeria com miniaturas. Tipos registrados pelo jogo aparecem sozinhos.
- **Controles** montados a partir de `fields`, `groups` e `palettes` do tipo (opções, números com limites, liga/desliga,
  cores), sem código específico por tipo. Cada mudança usa `setPart` e a animação em curso continua.
- **Nome**, **Aleatório** (sorteio de todos os campos a partir de uma semente: a mesma semente dá a mesma criatura),
  **Predefinição** (volta à predefinição escolhida).
- **Animações:** um botão por clipe do tipo (os marcados com `·1` tocam uma vez e voltam ao Parado), velocidade, pausa e
  barra de tempo, com uma marca dourada no instante do impacto (`userData.impact`).
- **Câmera:** arraste para girar, roda para aproximar; ela se enquadra sozinha do filhote ao dragão grande. **Régua** de
  altura em metros e **boneco** de 1,75 m para comparar o tamanho.
- **Arquivos:** Salvar e Abrir JSON (o mesmo formato de `c.config`; arquivo inválido mostra um aviso, e campos fora do
  limite são ajustados com aviso), Exportar GLB com todas as animações e Baixar imagem (PNG).
- Funciona em janela estreita (o painel desce para baixo da vista).

![Dragão com o boneco de 1,75 m](previas/pagina/dragao.png)

O arquivo montado é gerado de `app/criaturas.src.html` (o motor, o rig e os tipos são colados num script só, cada tipo
no seu escopo):

```
npm run montar                 # gera app/criaturas.html e exemplos/cena-criaturas.html
npm run montar -- --conferir   # só confere se estão em dia
```

`exemplos/cena-criaturas.html` (veja "Exemplos") é uma cena com dezenas de criaturas andando.

## Instalação

three (0.170 a 0.187), o motor e o rig são `peerDependencies`: o projeto fica com uma única cópia de cada. Enquanto o rig
e este pacote não estão no GitHub, use os repositórios locais:

```json
"dependencies": {
  "three": "0.187.0",
  "guigo-voxel-engine": "github:guigospace/guigo-voxel-engine#v0.3.0",
  "guigo-voxel-rig": "git+file:///C:/Users/guilh/Projetos/guigo-voxel-rig#v0.3.0",
  "guigo-voxel-creature-creator": "git+file:///C:/Users/guilh/Projetos/guigo-voxel-creature-creator"
}
```

## Uso

```js
import * as THREE from 'three';
import { createCreature, QUADRUPED_PRESETS } from 'guigo-voxel-creature-creator';

const c = createCreature('quadruped', { ...QUADRUPED_PRESETS.horse, mane: 'mane' }, { cache: true });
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
| `createCreature(type, cfg, { bake, cache, warnings })` | cria uma criatura. `cache: true` divide geometrias e clipes iguais; `bake: 0.04` grava a variação de cor (para GLB) |
| `createCreatureLOD(type, cfg, { distances, factors, … })` | com níveis de detalhe: chame `c.lod.update(camera)`. Cada nível reduzido é uma malha só (um desenho em vez de dezenas) e a animação não para na troca de nível |
| `normalizeCreature(type, cfg, warnings?)` | completa e corrige uma configuração (campos ausentes ficam no padrão, valores inválidos são ajustados, campos desconhecidos saem, com aviso) |
| `registerCreatureType(id, rigDef)` | registra um tipo (definição de `defineRig`, do rig) |
| `CREATURE_TYPES`, `creatureType(id)` | rigs registrados: `fields`, `groups`, `groupLabels`, `palettes`, `defaults` montam a interface |
| `QUADRUPED_PRESETS`, `DRAGON_PRESETS`, `BIRD_PRESETS`, `SERPENT_PRESETS`, `OCTOPUS_PRESETS` | configurações completas, cada uma com `name`; passe a `createCreature(tipo, preset)` |

A criatura tem o formato do personagem humanoide: `group`, `clips`, `config` (com `type` e `name`), `measurements`,
`heightMeters`, `sockets`, `setPart`, `updateConfig`, `addClip`, `removeClip`, `hasClip`, `cache`, `dispose`, e mais
`collision` (as regras para `validateAnimation(c, clip, { rules: c.collision })`, do rig). Convenções: 1 voxel = 2,5 cm;
X direita, Y cima, a criatura olha para +Z (o lado direito é -X), com os pés (ou a barriga) em y = 0.

## Os cinco tipos

Cada tipo traz os seus campos (agrupados como em `setPart(grupo, valores)`), as predefinições, os clipes e os encaixes.
Todos os clipes de laço fecham sem salto; os de uma vez (ataques, dano, morte…) começam e terminam na pose de repouso,
exceto `Death` e `Sit`, que ficam na pose final.

### `quadruped` — Quadrúpede

![Quadrúpede: predefinições](previas/quadruped/presets.png)

Do cachorro ao cavalo, passando por gato, lobo, raposa e veado: o porte, as pernas, o focinho, as orelhas, a crina, os chifres e a cauda definem quem é. Predefinições (`QUADRUPED_PRESETS`): `dog` Cachorro, `wolf` Lobo, `fox` Raposa, `cat` Gato, `horse` Cavalo, `deer` Veado.

| grupo | campo | o que é | valores |
|---|---|---|---|
| `body` | `build` | Porte | `slim`, `medium`, `heavy` |
| `body` | `body` | Comprimento do corpo | 16–36, de 2 em 2 |
| `body` | `legs` | Altura das pernas | 6–24 |
| `body` | `limbs` | Pernas | `stout`, `slender` |
| `body` | `paws` | Pés | `paws`, `hooves` |
| `body` | `socks` | Meias | `none`, `dark`, `light` |
| `body` | `fur` | Pelo | cor (`RRGGBB`) |
| `body` | `belly` | Barriga e focinho | cor (`RRGGBB`) |
| `body` | `coat` | Pelagem | `plain`, `spots`, `patches`, `stripes` |
| `body` | `coatColor` | Cor das marcas | cor (`RRGGBB`) |
| `head` | `neck` | Segmentos do pescoço | 2–6 |
| `head` | `muzzle` | Focinho | `flat`, `short`, `medium`, `long` |
| `head` | `ears` | Orelhas | liga/desliga |
| `head` | `earShape` | Forma das orelhas | `pointed`, `droopy`, `round`, `long`, `none` |
| `head` | `mane` | Juba | `none`, `mane`, `ruff` |
| `head` | `maneColor` | Cor da crina | cor (`RRGGBB`) |
| `head` | `horns` | Chifres | `none`, `horns`, `antlers` |
| `head` | `hornColor` | Cor dos chifres | cor (`RRGGBB`) |
| `head` | `eyes` | Olhos | cor (`RRGGBB`) |
| `tail` | `tail` | Segmentos da cauda | 0–10 |
| `tail` | `tailStyle` | Cauda | `thin`, `bushy`, `stub`, `horse` |
| `tail` | `tailTip` | Ponta clara | liga/desliga |

**Clipes:** `Idle`, `Walk`, `Run`, `Attack` (uma vez, `userData.impact`), `Hit` (uma vez), `Death` (uma vez), `Jump` (uma vez), `Sit` (uma vez). Os de uma vez trazem `clip.userData.loop === false` e, quando há um instante de contato, `userData.impact` (em segundos); os demais são laços fechados (`userData.loop === true`).

**Ossos:** `Corpo` > `Pescoco1…N` > `Cabeca` > `Mandibula`, `OrelhaD`/`OrelhaE`; `Corpo` > `Cauda1…N`; `Corpo` > `PataDF` > `CanelaDF` (D/E = direita/esquerda, F/T = frente/trás).

**Encaixes** (`c.sockets`, para `mountWeapons`): `boca` (`mouth`, na `Cabeca`), `costas` (`back`, no `Corpo`) e `cauda` (`tail`, na ponta da cauda).

### `dragon` — Dragão

![Dragão: predefinições](previas/dragon/presets.png)

O `size` vai do filhote (cerca de 0,5 m) ao dragão grande (mais de 2 m), e a câmera da página se ajusta sozinha. Predefinições (`DRAGON_PRESETS`): `fire` Dragão de fogo, `ice` Dragão de gelo, `forest` Dragão da floresta, `shadow` Dragão das sombras, `hatchling` Filhote, `wyvern` Serpe.

| grupo | campo | o que é | valores |
|---|---|---|---|
| `body` | `size` | Porte | `hatchling`, `medium`, `large` |
| `body` | `build` | Constituição | `slim`, `medium`, `heavy` |
| `body` | `crest` | Crista | `spikes`, `fin`, `plates`, `none` |
| `body` | `scales` | Escamas | cor (`RRGGBB`) |
| `body` | `belly` | Barriga | cor (`RRGGBB`) |
| `body` | `detail` | Chifres, garras e crista | cor (`RRGGBB`) |
| `head` | `neck` | Segmentos do pescoço | 2–8 |
| `head` | `horns` | Chifres | `straight`, `curved`, `crown`, `none` |
| `head` | `snout` | Focinho | `short`, `medium`, `long`, `broad` |
| `head` | `eyes` | Olhos | cor (`RRGGBB`) |
| `wings` | `wings` | Asas | `back`, `wyvern`, `none` |
| `wings` | `wingSize` | Tamanho das asas | `small`, `medium`, `large` |
| `wings` | `membrane` | Membrana | cor (`RRGGBB`) |
| `tail` | `tail` | Segmentos da cauda | 3–12 |
| `tail` | `tailTip` | Ponta da cauda | `spear`, `club`, `plain` |

**Clipes:** `Idle`, `Walk`, `Run`, `Attack` (uma vez, `userData.impact`), `TailAttack` (uma vez, `userData.impact`), `Breath` (uma vez, `userData.impact`), `Hit` (uma vez), `Death` (uma vez), `Fly`. Os de uma vez trazem `clip.userData.loop === false` e, quando há um instante de contato, `userData.impact` (em segundos); os demais são laços fechados (`userData.loop === true`).

**Ossos:** `Corpo` > `Pescoco1…N` > `Cabeca` > `Mandibula`; `Corpo` > `Cauda1…N`; quatro patas (`CoxaDF` > `CanelaDF` > `PeDF`…) e duas asas (`BracoAsaD` > `AntebracoAsaD` > `MembranaAsaD1…3`). Com `wings: wyvern` as asas ficam no lugar das patas da frente; com `none` os ossos das asas não existem.

**Encaixes** (`c.sockets`, para `mountWeapons`): `boca` (`mouth`, na `Cabeca`), `costas` (`back`) e `cauda` (`tail`, na ponta).

### `bird` — Ave

![Ave: predefinições](previas/bird/presets.png)

Predefinições (`BIRD_PRESETS`): `hen` Galinha, `crow` Corvo, `eagle` Águia, `owl` Coruja, `duck` Pato, `mount` Ave de montaria.

| grupo | campo | o que é | valores |
|---|---|---|---|
| `body` | `size` | Porte | `small`, `medium`, `large`, `giant` |
| `body` | `build` | Corpo | `round`, `slender` |
| `body` | `plumage` | Plumagem | cor (`RRGGBB`) |
| `body` | `belly` | Barriga | cor (`RRGGBB`) |
| `legs` | `legs` | Altura das pernas | 2–28 |
| `legs` | `feet` | Pés | `claws`, `webbed` |
| `head` | `neck` | Segmentos do pescoço | 1–5 |
| `head` | `head` | Cabeça | `small`, `normal`, `big` |
| `head` | `beak` | Bico | `short`, `hook`, `long`, `flat` |
| `head` | `crest` | Crista | `none`, `comb`, `tuft`, `crown`, `horns`, `plume` |
| `head` | `face` | Olhos | `side`, `front` |
| `head` | `bill` | Bico e pés | cor (`RRGGBB`) |
| `head` | `detail` | Detalhes (crista, papo) | cor (`RRGGBB`) |
| `head` | `eyes` | Olhos | cor (`RRGGBB`) |
| `wings` | `wings` | Asas | `short`, `medium`, `long` |
| `wings` | `wingColor` | Asas e cauda | cor (`RRGGBB`) |
| `tail` | `tail` | Cauda | `short`, `fan`, `long` |

**Clipes:** `Idle`, `Walk`, `Run`, `Fly`, `Glide`, `TakeOff` (uma vez), `Attack` (uma vez, `userData.impact`), `ClawAttack` (uma vez, `userData.impact`), `Hit` (uma vez), `Death` (uma vez). Os de uma vez trazem `clip.userData.loop === false` e, quando há um instante de contato, `userData.impact` (em segundos); os demais são laços fechados (`userData.loop === true`).

**Ossos:** `Corpo` > `Pescoco1…N` > `Cabeca` > `Mandibula`; `Corpo` > `Cauda1`; asas (`AsaD` > `AntebracoD` > `PenasD`) e pernas (`CoxaD` > `PernaD` > `PeD`).

**Encaixes** (`c.sockets`, para `mountWeapons`): `boca` (`mouth`), `garraD` e `garraE` (`claw`, nos pés) e `costas` (`back`).

### `serpent` — Serpente

![Serpente: predefinições](previas/serpent/presets.png)

Predefinições (`SERPENT_PRESETS`): `viper` Víbora, `cobra` Naja, `rattlesnake` Cascavel, `coral` Coral, `seaSerpent` Serpente marinha, `giant` Serpente gigante.

| grupo | campo | o que é | valores |
|---|---|---|---|
| `body` | `length` | Segmentos do corpo | 14–40 |
| `body` | `girth` | Grossura (voxels) | 4–12, de 2 em 2 |
| `body` | `taper` | Afinamento | `even`, `gradual`, `whip` |
| `body` | `pattern` | Escamas | `plain`, `stripes`, `diamonds`, `rings` |
| `body` | `crest` | Crista | `none`, `spikes`, `fin` |
| `body` | `scales` | Cor principal | cor (`RRGGBB`) |
| `body` | `belly` | Barriga | cor (`RRGGBB`) |
| `body` | `mark` | Cor do padrão | cor (`RRGGBB`) |
| `body` | `fin` | Crista e barbatanas | cor (`RRGGBB`) |
| `head` | `head` | Cabeça | `round`, `triangular` |
| `head` | `fangs` | Presas | liga/desliga |
| `head` | `hood` | Capelo | liga/desliga |
| `head` | `eyes` | Olhos | cor (`RRGGBB`) |
| `head` | `tongue` | Língua | cor (`RRGGBB`) |
| `tail` | `rattle` | Chocalho | liga/desliga |
| `tail` | `tailFin` | Barbatana da cauda | liga/desliga |

**Clipes:** `Idle`, `Walk`, `Run`, `Attack` (uma vez, `userData.impact`), `Coil`, `Hit` (uma vez), `Death` (uma vez). Os de uma vez trazem `clip.userData.loop === false` e, quando há um instante de contato, `userData.impact` (em segundos); os demais são laços fechados (`userData.loop === true`).

**Ossos:** `Corpo` > `Frente1…N` > `Cabeca` > `Mandibula`, `Lingua` > `PontaLingua`; `Corpo` > `Cauda1…N`. O corpo é uma cadeia que ondula (a cabeça acompanha o caminho do corpo).

**Encaixes** (`c.sockets`, para `mountWeapons`): `boca` (`mouth`, na `Cabeca`) e `cauda` (`tail`, na ponta).

### `octopus` — Polvo

![Polvo: predefinições](previas/octopus/presets.png)

Predefinições (`OCTOPUS_PRESETS`): `common` Polvo comum, `ringed` Polvo de anéis, `squid` Lula, `kraken` Monstro marinho, `cyclops` Olho só, `baby` Filhote.

| grupo | campo | o que é | valores |
|---|---|---|---|
| `body` | `size` | Tamanho da cabeça | 5–16 |
| `body` | `mantle` | Manto | `round`, `long`, `pointed` |
| `body` | `fins` | Nadadeiras | liga/desliga |
| `tentacles` | `tentacles` | Tentáculos | 4–10 |
| `tentacles` | `segments` | Segmentos por tentáculo | 3–10 |
| `tentacles` | `thickness` | Grossura | 1–4 |
| `face` | `eyes` | Olhos | `two`, `one`, `many` |
| `face` | `beak` | Bico | liga/desliga |
| `face` | `iris` | Olhos (pupila) | cor (`RRGGBB`) |
| `skin` | `pattern` | Padrão da pele | `plain`, `spots`, `rings` |
| `skin` | `skin` | Pele | cor (`RRGGBB`) |
| `skin` | `suckers` | Ventosas | cor (`RRGGBB`) |
| `skin` | `markings` | Cor do padrão | cor (`RRGGBB`) |

**Clipes:** `Idle`, `Walk`, `Run`, `Swim`, `Attack` (uma vez, `userData.impact`), `Grab` (uma vez), `Hit` (uma vez), `Death` (uma vez). Os de uma vez trazem `clip.userData.loop === false` e, quando há um instante de contato, `userData.impact` (em segundos); os demais são laços fechados (`userData.loop === true`).

**Ossos:** `Corpo` > `Manto`; `Corpo` > `BaseA…H` > `TentaculoA1…N` (um tentáculo por letra, até o número de `tentacles`).

**Encaixes** (`c.sockets`, para `mountWeapons`): `tentaculo1…8` (`tentacle`, na ponta de cada tentáculo que existe).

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

Um tipo é uma definição de esqueleto do rig (veja "Esqueleto declarado por dados" no README dele): campos, ossos,
encaixes e clipes. O mínimo para a criatura aparecer, andar **e** ganhar controles no criador:

```js
import { chainPose } from 'guigo-voxel-rig';
import { registerCreatureType, createCreature, creatureType } from 'guigo-voxel-creature-creator';

registerCreatureType('minhoca', {
  id: 'minhoca', name: 'Minhoca',
  fields: {
    n: { type: 'number', label: 'Segmentos', group: 'body', default: 6, min: 2, max: 20 },
    skin: { type: 'color', label: 'Pele', group: 'body', default: 'D88A8A', palette: 'skin' },
  },
  groups: { body: 'Corpo' },                                  // título de cada grupo na interface
  palettes: { skin: ['D88A8A', 'B07A44', '9A8A5A'] },
  bones: [
    { name: 'Cabeca', pivot: [0, 0, 0], draw: (v, { colors }) => v.box(-1, 0, 0, 1, 2, 3, colors.skin) },
    { chain: 'Corpo', parent: 'Cabeca', count: ({ cfg }) => cfg.n, pivot: [0, 0, 0], step: [0, 0, -2],
      draw: (v, { colors }) => v.box(-1, 0, -2, 1, 2, 0, colors.skin) },
  ],
  sockets: [{ name: 'boca', type: 'mouth', bone: 'Cabeca', position: [0, 1, 3] }],
  clips: [{ name: 'base', create: ({ clip, chains }) => {
    const onda = (t) => chainPose(chains.Corpo, (_, i) => [0, 12 * Math.sin(2 * Math.PI * t - i), 0]);
    return {
      Idle: clip('Idle', 2, [{ t: 0, p: {} }, { t: 2, p: {} }]),
      Walk: clip('Walk', 1, [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, p: onda(t) }))),
    };
  } }],
});

const m = createCreature('minhoca', { n: 9 });
creatureType('minhoca').fields;   // o criador visual (app/criaturas.html) já lista o tipo e monta os controles dele
```

Um tipo do pacote é um arquivo de `src/types/`, registrado em `src/types/builtin.js` e com o seu teste em
`testes/tipos/`; [`quadruped.js`](src/types/quadruped.js) é o modelo. Clipes novos para um tipo que já existe:
`CREATURE_TYPES.quadruped.clips.register(fábrica, { name, priority, when })`.

Dicas de modelagem: uma malha que entra em outra não pode ter laterais no mesmo plano dela (faces piscando);
`findCoplanarFaces(c)`, do rig, acha as que sobrarem. Ajuda: pivô em meio voxel para uma peça de largura ímpar dentro de
uma par, e 1 mm de desencontro entre os segmentos de uma cadeia. Nomes de ossos e textos de interface em português;
código e API em inglês. Clipes de uma vez: `clip(nome, duração, chaves, false)` (o quarto argumento é o laço); o instante de contato de um golpe vai em `Attack.userData.impact = segundos`, e o criador visual o marca na barra de tempo.

## Junto com o criador de personagens

As criaturas têm o formato de um personagem (`group`, `clips`, `config`, `sockets`, `setPart`…), então o jogo as trata do
mesmo jeito: o mesmo `THREE.AnimationMixer`, o mesmo cache e LOD do rig, o mesmo `mountWeapons(group, sockets, …)` nos
encaixes. Os dois pacotes compartilham `guigo-voxel-engine` e `guigo-voxel-rig` (^0.3.0) e podem coexistir no mesmo
projeto, cada um com os seus tipos de partes:

```js
import { createCharacter } from 'guigo-voxel-character-creator';
import { createCreature, QUADRUPED_PRESETS } from 'guigo-voxel-creature-creator';

const heroi = createCharacter({ /* … */ }, { cache: true });
const montaria = createCreature('quadruped', QUADRUPED_PRESETS.horse, { cache: true });
// o encaixe `costas` da montaria é um nó `Encaixe_costas` no grupo: é onde o cavaleiro vai
montaria.group.getObjectByName('Encaixe_costas').add(heroi.group);
```

O cache (`cache: true`) é o `sharedCharacterCache()` do rig, o mesmo para os dois: partes iguais, de personagens e de
criaturas, dividem geometria.

## Exemplos

- [`exemplos/cena-criaturas.html`](exemplos/cena-criaturas.html): dezenas de criaturas dos cinco tipos andando, com cache
  e LOD (painel com níveis, chamadas de desenho e geometrias reaproveitadas). Abre do disco; o fonte é
  `cena-criaturas.src.html` e se monta com `npm run montar`.

![Cena de criaturas](previas/pagina/cena.png)

- [`exemplos/monstros.html`](exemplos/monstros.html): galeria com 14 monstros de RPG. Oito usam tipos novos, registrados em
  [`exemplos/monstros.js`](exemplos/monstros.js) com `registerCreatureType`, como um jogo faria (slime, esqueleto, aranha,
  mímico, olho flutuante, golem e hidra); os outros são predefinições do pacote e personagens do criador de personagens em
  GLB (`humanoides.js`). Teste: `npm run testar:monstros`; prévias: `npm run previas:monstros`.

![Galeria de monstros](previas/monstros/Idle.png)

## TypeScript

Os tipos ficam em `tipos/` (gerados do JSDoc por `npm run tipos`). `testes/consumo-ts/` mostra o uso com os cinco tipos,
as predefinições, um tipo próprio, o cache, o LOD e os encaixes.

## Desenvolvimento

```
npm install
npm run testar         # API (criaturas.mjs) e clipes de cada tipo (animacoes.mjs)
npm run testar:tipos   # a bateria de cada tipo (testes/tipos/*.mjs), em processos paralelos
npm run testar:pagina  # monta a página, abre no navegador leve e usa tudo (precisa do chrome-headless-shell)
npm run tipos          # gera tipos/
npm run testar:ts      # consumo em TypeScript, com o rig e o motor
npm run montar         # gera app/criaturas.html e exemplos/cena-criaturas.html
npm run previas:pagina # refaz os prints de previas/pagina/
npm run previa         # prévia de uma criatura em PNG (opções no começo de ferramentas/previa.mjs)
```

O navegador dos testes e dos prints é o chrome-headless-shell do Playwright (`CHROME_HEADLESS` aponta para outro).

Licença: ainda não definida (`UNLICENSED`).
