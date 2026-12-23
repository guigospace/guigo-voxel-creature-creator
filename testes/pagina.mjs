// pagina.mjs — testes da página do criador (app/criaturas.html) e da cena de exemplo.
//
//   node testes/pagina.mjs
//
// Confere que os HTML montados estão em dia e, no chrome-headless-shell (sem rede: o Three.js do CDN é servido do
// node_modules), abre do disco, troca de tipo, aplica todas as predefinições, toca todas as animações, mexe nos
// controles, sorteia com semente, salva e reabre o JSON (inclusive arquivos inválidos), exporta GLB e PNG, confere a
// janela estreita e que o console ficou sem erros.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirNavegador, RAIZ } from '../ferramentas/navegador.mjs';
import { CREATURE_TYPES, normalizeCreature, QUADRUPED_PRESETS, DRAGON_PRESETS, BIRD_PRESETS, SERPENT_PRESETS, OCTOPUS_PRESETS, createCreature } from '../src/index.js';
import { fim, ok } from './comum.mjs';

const PRESETS = { quadruped: QUADRUPED_PRESETS, dragon: DRAGON_PRESETS, bird: BIRD_PRESETS, serpent: SERPENT_PRESETS, octopus: OCTOPUS_PRESETS };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const ordenado = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))));

// ---------- 1. os HTML montados estão em dia ----------
const conferir = spawnSync(process.execPath, ['ferramentas/montar-criaturas.mjs', '--conferir'], { cwd: RAIZ, encoding: 'utf8' });
assert.equal(conferir.status, 0, 'os HTML montados estão desatualizados (rode npm run montar):\n' + conferir.stdout + conferir.stderr);
ok('app/criaturas.html e exemplos/cena-criaturas.html estão em dia');

const pasta = mkdtempSync(path.join(os.tmpdir(), 'criaturas-pagina-'));
const nav = await abrirNavegador({ largura: 1400, altura: 900 });
const $ = (js) => nav.avaliar(js);
const clicar = (seletor) => $(`(() => { const e = document.querySelector(${JSON.stringify(seletor)}); if (!e) throw new Error('sem elemento: ' + ${JSON.stringify(seletor)}); e.click(); return true; })()`);
const config = () => $('JSON.parse(JSON.stringify(criador.criatura.config))');
/** Pega o arquivo baixado de índice i: { nome, bytes }. */
async function baixado(i) {
  await nav.esperar(`window.__downloads.length > ${i}`, 30000, 'download ' + i);
  const r = await $(`(async () => { const d = window.__downloads[${i}]; const b = new Uint8Array(await d.blob.arrayBuffer()); let s = ''; for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192)); return { nome: d.nome, b64: btoa(s) }; })()`);
  return { nome: r.nome, bytes: Buffer.from(r.b64, 'base64') };
}
try {
  // ---------- 2. abre do disco ----------
  await nav.abrir('app/criaturas.html');
  await nav.esperar('window.criador && window.criador.criatura', 30000, 'a página montar a criatura');
  assert.equal(await $('document.title'), 'Criador de Criaturas');
  const tipos = Object.keys(CREATURE_TYPES);
  assert.deepEqual(await $(`[...document.querySelectorAll('#tipos .tipo')].map((b) => b.dataset.tipo)`), tipos);
  ok(`abre do disco, com um botão para cada tipo registrado (${tipos.join(', ')})`);

  // as miniaturas (tipos e predefinições do primeiro tipo) chegam sem travar a página
  await nav.esperar(`[...document.querySelectorAll('#tipos img, #predef img')].every((i) => i.src.startsWith('data:image/png'))`, 40000, 'miniaturas');
  ok('as miniaturas dos tipos e das predefinições aparecem');

  const rodapeOk = await $(`['aleatorio','voltar','salvar','carregar','imagem','glb'].every((i) => document.getElementById(i))`);
  assert.ok(rodapeOk); assert.equal(await $(`document.getElementById('secaoArmas').hidden`), false, 'seção Armas');

  // ---------- 3. cada tipo: controles dos campos, predefinições e animações ----------
  for (const tipo of tipos) {
    const rig = CREATURE_TYPES[tipo], presets = PRESETS[tipo] || {};
    await clicar(`#tipos [data-tipo="${tipo}"]`);
    await nav.esperar(`criador.tipo === ${JSON.stringify(tipo)}`);
    const campos = await $(`[...document.querySelectorAll('#controles [data-campo]')].map((e) => e.dataset.campo)`);
    assert.deepEqual(campos.sort(), Object.keys(rig.fields).sort(), `${tipo}: um controle por campo`);
    const grupos = await $(`[...document.querySelectorAll('#controles > details')].map((e) => e.dataset.grupo)`);
    assert.deepEqual(grupos, Object.keys(rig.groups), `${tipo}: um bloco por grupo`);
    const cartoes = await $(`[...document.querySelectorAll('#predef .cartao')].map((e) => e.dataset.pre)`);
    assert.deepEqual(cartoes, ['', ...Object.keys(presets)], `${tipo}: padrão e predefinições`);
    // os botões de animação são os clipes do tipo, e a marca de impacto segue userData.impact
    const clipes = await $(`Object.entries(criador.criatura.clips).map(([k, c]) => [k, c.userData.loop !== false, c.userData.impact ?? null, c.duration])`);
    assert.deepEqual(await $(`[...document.querySelectorAll('#barra .op')].map((b) => b.dataset.anim)`), clipes.map((c) => c[0]), `${tipo}: botões de animação`);
    ok(`${tipo}: ${campos.length} controles em ${grupos.length} grupos, ${cartoes.length} cartões e ${clipes.length} animações`);

    // todas as predefinições, com a configuração resultante igual à normalizada
    for (const [id, p] of Object.entries(presets)) {
      await clicar(`#predef [data-pre="${id}"]`);
      const esperado = normalizeCreature(tipo, p, []);
      const atual = await config();
      assert.equal(ordenado(atual), ordenado(esperado), `${tipo}/${id}: a configuração aplicada`);
      assert.ok(await $('criador.criatura.heightMeters') > 0);
      assert.equal(await $(`document.querySelector('#predef .cartao.on')?.dataset.pre`), id, `${tipo}/${id}: o cartão fica marcado`);
      assert.equal(await $(`document.getElementById('name').value`), p.name || esperado.name);
    }
    ok(`${tipo}: ${Object.keys(presets).length} predefinições aplicadas`);

    // todas as animações; as de uma vez voltam ao Idle sozinhas (a 2×, para o teste ser curto)
    await $(`(() => { const v = document.getElementById('vel'); v.value = '2'; v.onchange({ target: v }); })()`);
    for (const [nome, laco] of clipes) {
      const [impacto, duracao] = await $(`[criador.criatura.clips['${nome}'].userData.impact ?? null, criador.criatura.clips['${nome}'].duration]`);   // dos clipes da criatura atual (a duração muda com a configuração)
      await clicar(`#barra [data-anim="${nome}"]`);
      assert.equal(await $('criador.animacao'), nome);
      assert.equal(await $('criador.acao.loop === 2201'), laco, `${tipo}/${nome}: laço (${laco})`);   // LoopRepeat = 2201, LoopOnce = 2200
      const marca = await $(`(() => { const m = document.getElementById('marca'); return m.style.display === 'none' ? null : parseFloat(m.style.left); })()`);
      if (impacto == null) assert.equal(marca, null, `${tipo}/${nome}: sem marca de impacto`);
      else assert.ok(Math.abs(marca - impacto / duracao * 100) < 0.01, `${tipo}/${nome}: a marca em ${impacto / duracao * 100}% (veio ${marca})`);
      await pausa(120);
      if (!laco) { await nav.esperar(`criador.animacao === 'Idle'`, duracao * 1000 + 6000, `${tipo}/${nome} voltar ao Idle`); }
    }
    await $(`(() => { const v = document.getElementById('vel'); v.value = '1'; v.onchange({ target: v }); })()`);
    ok(`${tipo}: ${clipes.length} animações tocam (${clipes.filter((c) => !c[1]).length} de uma vez voltam ao Idle)`);
  }

  // ---------- 4. mexer nos controles mantém a animação ----------
  await clicar('#tipos [data-tipo="quadruped"]');
  await nav.esperar(`criador.tipo === 'quadruped'`);
  await clicar('#barra [data-anim="Walk"]');
  await pausa(700);
  const t0 = await $('criador.acao.time'), clipAntes = await $('criador.acao.getClip().name');
  const campos = CREATURE_TYPES.quadruped.fields;
  const opcao = Object.entries(campos).find(([, f]) => f.type === 'option' && f.group === 'head')[0];
  const antes = await config();
  const novoValor = campos[opcao].options.map((o) => o[0]).find((v) => v !== antes[opcao]);
  await clicar(`#controles [data-campo="${opcao}"] .op[data-v="${novoValor}"]`);
  assert.equal((await config())[opcao], novoValor, 'opção');
  await clicar('#controles [data-campo="ears"] input');
  assert.equal((await config()).ears, !antes.ears, 'liga/desliga');
  await $(`(() => { const i = document.querySelector('#controles [data-campo="tail"] input'); i.value = '8'; i.dispatchEvent(new Event('input')); })()`);
  await nav.esperar(`criador.criatura.config.tail === 8`);
  await clicar('#controles [data-campo="fur"] .amostra:nth-of-type(2)');
  const cor = await $(`document.querySelector('#controles [data-campo="fur"] .amostra:nth-of-type(2)').dataset.v`);
  assert.equal((await config()).fur, cor, 'cor');
  assert.equal(await $('criador.animacao'), 'Walk');
  assert.equal(await $('criador.acao.getClip().name'), clipAntes);
  assert.ok(await $('criador.acao.time') !== 0 && await $('criador.acao.isRunning()'), 'a animação continua depois das trocas');
  ok('opção, liga/desliga, número e cor mudam a criatura e a animação continua (setPart)');

  // ---------- armas: um seletor por encaixe, cores e desarmar ----------
  const escolher = (encaixe, id) => $(`(() => { const s = document.querySelector('#armas [data-encaixe="${encaixe}"] select'); s.value = ${JSON.stringify(id)}; if (s.value !== ${JSON.stringify(id)}) throw new Error('sem a arma ${id}'); s.dispatchEvent(new Event('change')); return true; })()`);
  for (const [tipo, encaixe, arma] of [['quadruped', 'boca', 'sword1H'], ['dragon', 'cauda', 'axe2H'], ['bird', 'garraD', 'dagger'], ['serpent', 'cauda', 'dagger'], ['octopus', 'tentaculo2', 'shield']]) {
    await $(`criador.tipo === '${tipo}' || (document.querySelector('#tipos [data-tipo="${tipo}"]').click(), true)`);
    await nav.esperar(`criador.tipo === '${tipo}'`);
    await escolher(encaixe, arma);
    assert.equal((await config()).weapons[encaixe].id, arma);
    assert.ok(await $(`!!criador.criatura.weapons.${encaixe}`), tipo + ': malha da arma');
    await $(`(() => { const c = document.querySelector('#armas [data-encaixe="${encaixe}"] input'); c.value = '#ff8800'; c.dispatchEvent(new Event('change')); })()`);
    assert.equal((await config()).weapons[encaixe].color1, 'FF8800');
    await escolher(encaixe, '');
    assert.ok(!((await config()).weapons || {})[encaixe] && !(await $(`!!criador.criatura.weapons.${encaixe}`)), tipo + ': desarmado');
  }
  ok('Armas: cada tipo equipa, troca de cor e desarma');
  await clicar('#tipos [data-tipo="quadruped"]'); await nav.esperar(`criador.tipo === 'quadruped'`);

  // nome
  await $(`(() => { const i = document.getElementById('name'); i.value = 'Teste Peludo'; i.dispatchEvent(new Event('input')); })()`);
  assert.equal((await config()).name, 'Teste Peludo');
  // voltar à predefinição
  await clicar('#predef [data-pre="wolf"]');
  await clicar('#controles [data-campo="tailStyle"] .op:nth-child(2)');
  await clicar('#voltar');
  assert.equal(ordenado(await config()), ordenado(normalizeCreature('quadruped', QUADRUPED_PRESETS.wolf, [])), 'voltar à predefinição');
  ok('o nome é editável e "Predefinição" volta à predefinição escolhida');

  // ---------- 5. aleatório com semente ----------
  const sortear = async (s) => { await $(`document.getElementById('semente').value = '${s}'`); await clicar('#aleatorio'); return config(); };
  const a1 = await sortear(123), a2 = await sortear(123), a3 = await sortear(124);
  assert.equal(ordenado(a1), ordenado(a2), 'a mesma semente dá a mesma criatura');
  assert.notEqual(ordenado(a1), ordenado(a3));
  assert.equal(ordenado(normalizeCreature('quadruped', a1, [])), ordenado(a1), 'o sorteio é uma configuração válida');
  for (const t of tipos) {   // todos os tipos: várias sementes, sempre válidas e montáveis
    await clicar(`#tipos [data-tipo="${t}"]`); await nav.esperar(`criador.tipo === '${t}'`);
    for (let s = 1; s <= 6; s++) { const c = await sortear(s * 7919); assert.equal(ordenado(normalizeCreature(t, c, [])), ordenado(c), `${t} semente ${s}`); createCreature(t, c).dispose(); }
  }
  ok('Aleatório: mesma semente, mesma criatura; sorteios válidos em todos os tipos');

  // ---------- 6. salvar e abrir JSON ----------
  await clicar('#tipos [data-tipo="bird"]'); await nav.esperar(`criador.tipo === 'bird'`);
  await clicar('#predef [data-pre="eagle"]');
  const nSalvos = await $('window.__downloads.length');
  await clicar('#salvar');
  const salvo = await baixado(nSalvos);
  assert.match(salvo.nome, /\.json$/);
  const json = JSON.parse(salvo.bytes.toString('utf8'));
  assert.equal(ordenado(json), ordenado(await config()), 'o JSON salvo é o c.config');
  assert.equal(json.type, 'bird');
  // abre noutro tipo: volta ao pássaro com a mesma configuração
  await clicar('#tipos [data-tipo="octopus"]'); await nav.esperar(`criador.tipo === 'octopus'`);
  const arq = path.join(pasta, 'aguia.json'); writeFileSync(arq, salvo.bytes);
  await nav.subirArquivo('#arquivo', arq);
  await nav.esperar(`criador.tipo === 'bird'`, 10000, 'abrir o JSON');
  assert.equal(ordenado(await config()), ordenado(json));
  ok('Salvar JSON grava c.config e Abrir JSON o restaura (até noutro tipo)');

  // arquivo com campo estranho e valor fora dos limites: ajustado, com aviso
  writeFileSync(arq, JSON.stringify({ ...json, legs: 999, inventado: 1 }));
  await nav.subirArquivo('#arquivo', arq);
  await nav.esperar(`document.getElementById('aviso').style.display === 'block'`, 5000, 'aviso de ajuste');
  assert.ok((await config()).legs <= CREATURE_TYPES.bird.fields.legs.max);
  assert.ok(!(await $(`document.getElementById('aviso').classList.contains('erro')`)));
  // arquivos inválidos: aviso de erro, a criatura continua
  const antesInvalido = ordenado(await config());
  for (const [rotulo, texto] of [['JSON quebrado', '{nope'], ['lista', '[1,2]'], ['tipo desconhecido', '{"type":"unicornio"}'], ['texto', 'olá']]) {
    await $(`document.getElementById('aviso').style.display = 'none'`);
    writeFileSync(arq, texto); await nav.subirArquivo('#arquivo', arq);
    await nav.esperar(`document.getElementById('aviso').style.display === 'block' && document.getElementById('aviso').classList.contains('erro')`, 5000, 'aviso de erro: ' + rotulo);
    assert.equal(ordenado(await config()), antesInvalido, rotulo + ': a criatura não muda');
  }
  await clicar('#predef [data-pre="owl"]');   // e a página segue funcionando
  ok('arquivo com ajustes avisa; arquivo inválido mostra aviso sem quebrar');

  // ---------- 7. exportar GLB (um por tipo) e PNG ----------
  for (const t of tipos) {
    await clicar(`#tipos [data-tipo="${t}"]`); await nav.esperar(`criador.tipo === '${t}'`);
    const n = await $('window.__downloads.length');
    await clicar('#glb');
    const g = await baixado(n);
    assert.match(g.nome, /\.glb$/);
    assert.equal(g.bytes.toString('latin1', 0, 4), 'glTF');
    const tamJson = g.bytes.readUInt32LE(12), gl = JSON.parse(g.bytes.toString('utf8', 20, 20 + tamJson));
    const nClipes = await $('Object.keys(criador.criatura.clips).length');
    assert.equal(gl.animations.length, nClipes, `${t}: o GLB leva todas as animações`);
    assert.ok(gl.meshes.length > 0);
    for (const m of gl.meshes) for (const p of m.primitives) assert.ok(gl.accessors[p.indices ?? p.attributes.POSITION].count > 0, `${t}: sem primitivas vazias`);
  }
  ok(`Exportar GLB: ${tipos.length} tipos, com todas as animações e sem primitivas vazias`);
  const nPng = await $('window.__downloads.length');
  await clicar('#imagem');
  const png = await baixado(nPng);
  assert.equal(png.bytes.toString('latin1', 1, 4), 'PNG'); assert.match(png.nome, /\.png$/);
  ok('Baixar imagem gera um PNG');

  // ---------- 8. barra de tempo e vista ----------
  await clicar('#tipos [data-tipo="quadruped"]'); await nav.esperar(`criador.tipo === 'quadruped'`);
  await clicar('#barra [data-anim="Walk"]');
  await clicar('#pausa'); await pausa(200);
  const tA = await $('criador.acao.time'); await pausa(400);
  assert.equal(await $('criador.acao.time'), tA, 'pausa congela a animação');
  await $(`(() => { const t = document.getElementById('tempo'); t.value = '500'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); })()`);
  assert.ok(Math.abs(await $('criador.acao.time') - (await $('criador.acao.getClip().duration')) / 2) < 0.01, 'a barra posiciona o tempo');
  await clicar('#pausa');
  for (const id of ['girar', 'regua', 'boneco', 'enquadrar']) await clicar('#' + id);
  await clicar('#boneco'); await clicar('#girar');
  ok('pausa, barra de tempo e botões da vista funcionam');

  // ---------- 9. janela estreita ----------
  for (const [w, h] of [[390, 800], [700, 640]]) {
    await nav.tamanho(w, h); await pausa(400);
    const m = await $(`(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
      return { sw: document.documentElement.scrollWidth, iw: innerWidth, vista: r('palco'), painel: r('painel'), player: r('player'), acoes: r('acoes'), barra: r('barra') }; })()`);
    assert.ok(m.sw <= m.iw + 1, `${w}px: sem rolagem horizontal (${m.sw} > ${m.iw})`);
    assert.ok(m.vista.height >= 180 && m.vista.width >= w - 2, `${w}px: a vista cabe (${m.vista.width}x${m.vista.height})`);
    assert.ok(m.painel.height >= 150, `${w}px: o painel tem espaço (${m.painel.height})`);
    assert.ok(m.player.bottom <= h + 1, `${w}px: o player fica dentro da janela`);
    await $(`document.getElementById('painel').scrollTop = 1e6`); await pausa(150);   // as ações ficam no fim do painel: alcançáveis rolando
    const acoes = await $(`(() => { const b = document.getElementById('acoes').getBoundingClientRect(); return { bottom: b.bottom, top: b.top }; })()`);
    assert.ok(acoes.bottom <= h + 1 && acoes.top >= 0, `${w}px: as ações aparecem ao rolar o painel até o fim`);
    await $(`document.getElementById('painel').scrollTop = 0`);
    const tamCanvas = await $(`[document.querySelector('#palco canvas').clientWidth, document.querySelector('#palco canvas').clientHeight]`);
    assert.ok(Math.abs(tamCanvas[0] - m.vista.width) < 2, `${w}px: o canvas acompanha a vista`);
  }
  await nav.tamanho(1400, 900);
  ok('janela estreita (390 e 700 px): sem rolagem lateral, vista, player e ações visíveis');

  // ---------- 10. cena de exemplo ----------
  await nav.abrir('exemplos/cena-criaturas.html');
  await nav.esperar('window.cena && window.cena.bando.length === 40', 40000, 'a cena montar');
  const por = await $(`window.cena.bando.reduce((a, b) => { a[b.c.config.type] = (a[b.c.config.type] || 0) + 1; return a; }, {})`);
  assert.deepEqual(Object.keys(por).sort(), tipos.slice().sort(), 'a cena tem os cinco tipos');
  await pausa(1500);
  assert.ok(await $('window.cena.bando.every((b) => b.c.lod && b.c.group.position.lengthSq() > 0)'));
  const niveis = await $('document.getElementById("niveis").textContent');
  assert.match(niveis, /\d+ \/ \d+ \/ \d+/);
  ok('cena de exemplo: 40 criaturas dos cinco tipos, andando, com cache e LOD (' + niveis + ')');

  assert.deepEqual(nav.erros, [], 'erros no console:\n' + nav.erros.join('\n'));
  ok('nenhum erro no console');
} finally {
  await nav.fechar();
  rmSync(pasta, { recursive: true, force: true });
}
fim();
