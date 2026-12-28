// montar-criaturas.mjs — gera app/criaturas.html e exemplos/cena-criaturas.html (abrem direto do disco, sem servidor),
// colando o motor, o rig e os módulos do pacote num só <script type="module"> (ver ferramentas/montar.mjs).
// O Three.js vem do CDN (importmap do modelo).
//
//   node ferramentas/montar-criaturas.mjs              gera os dois arquivos
//   node ferramentas/montar-criaturas.mjs --conferir   só confere se estão em dia (sai com 1 se não)
import { spawnSync } from 'node:child_process';

const MOTOR = 'node_modules/guigo-voxel-engine/src/';
const RIG = 'node_modules/guigo-voxel-rig/src/';
// A ordem importa: uma `const` só existe depois de avaliada (defineRig antes dos tipos, que o chamam ao carregar).
const libs = [
  MOTOR + 'colors.js', MOTOR + 'voxel.js', MOTOR + 'lod.js', MOTOR + 'cache.js', MOTOR + 'objects.js',
  RIG + 'common.js', RIG + 'lazyClips.js', RIG + 'animations.js', RIG + 'weaponMesh.js', RIG + 'archetypes.js', RIG + 'sockets.js', RIG + 'weapons.js', RIG + 'basicWeapons.js',
  RIG + 'weaponDepth.js', RIG + 'validation.js', RIG + 'cache.js', RIG + 'swap.js', RIG + 'defineRig.js', RIG + 'buildRig.js', RIG + 'lod.js',
  'src/weapons.js', 'src/creature.js',
  'src/types/quadruped.js', 'src/types/dragon.js', 'src/types/bird.js', 'src/types/serpent.js', 'src/types/octopus.js',
  'src/types/builtin.js', 'src/lod.js',
];
// Cada tipo vai num escopo próprio: eles repetem nomes de ajuda (lerp, clamp, SEAM…) e o HTML montado é um escopo só.
const isolados = libs.filter((l) => (l.startsWith('src/types/') && l !== 'src/types/builtin.js') || l === 'src/weapons.js' || l.endsWith('basicWeapons.js'));
const ALVOS = [
  { modelo: 'app/criaturas.src.html', saida: 'app/criaturas.html' },
  { modelo: 'exemplos/cena-criaturas.src.html', saida: 'exemplos/cena-criaturas.html' },
  { modelo: 'exemplos/monstros.src.html', saida: 'exemplos/monstros.html', mais: ['exemplos/monstros.js', 'exemplos/humanoides.js'] },
];
let status = 0;
for (const a of ALVOS) {
  const args = ['ferramentas/montar.mjs', '--modelo', a.modelo, '--saida', a.saida,
    '--colado', 'guigo-voxel-engine', '--colado', 'guigo-voxel-rig', '--colado', 'guigo-voxel-creature-creator', ...[...isolados, ...(a.mais || []).slice(0, 1)].flatMap((l) => ['--isolado', l]), ...[...libs, ...(a.mais || [])].flatMap((l) => ['--lib', l]), ...process.argv.slice(2)];
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' });
  status ||= r.status ?? 1;
}
process.exit(status);
