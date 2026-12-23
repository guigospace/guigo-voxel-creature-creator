// comum.mjs — utilidades dos testes.
import { contentHasher, animationClipKey, pathOf } from 'guigo-voxel-rig';

let n = 0;
export const ok = (nome) => { n++; console.log('  ok  ' + nome); };
export const fim = () => console.log(`\n${n} testes ok`);
export const osso = (c, nome) => c.group.getObjectByName(nome);

/** Hash de tudo o que foi montado: nós, transformações, geometrias e clipes. */
export function impressao(c) {
  const h = contentHasher();
  c.group.traverse((o) => {
    h.str(pathOf(o, c.group));
    for (const v of [...o.position.toArray(), ...o.quaternion.toArray()]) h.num(v);
    if (o.isMesh) for (const k of ['position', 'normal', 'color']) for (const v of o.geometry.getAttribute(k).array) h.num(v);
  });
  for (const k of Object.keys(c.clips).sort()) h.str(animationClipKey(c.clips[k]));
  return h.item().key();
}
