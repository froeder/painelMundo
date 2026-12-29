'use strict';
// Alerta de 0 a 5, por tema, para cada país e para o mundo.
const { faixa, limita } = require('./util');
const { TEMA } = require('./fontes');

const TEMAS = { paz: 'Paz', catastrofe: 'Catástrofes', clima: 'Clima', ambiente: 'Meio ambiente' };
const NIVEIS_ALERTA = ['Calmo', 'Baixo', 'Moderado', 'Alto', 'Muito alto', 'Extremo'];
const CORTES = [8, 25, 45, 65, 82];
const grau = v => v == null ? null : CORTES.filter(c => v >= c).length;
const nf = (v, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const media = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const mistura = pares => { const l = pares.filter(p => p[0] != null), t = l.reduce((s, p) => s + p[1], 0); return t ? l.reduce((s, p) => s + p[0] * p[1], 0) / t : null; };
const plural = (n, um, varios) => `${nf(n)} ${n === 1 ? um : varios}`;

const AMBIENTAIS = new Set(['DR', 'WF']); // seca e fogo contam em meio ambiente
const PONTOS = { vermelho: { EQ: 85, TC: 90, FL: 85, VO: 80, DR: 75, WF: 80 }, laranja: { EQ: 45, TC: 55, FL: 50, VO: 45, DR: 40, WF: 45 } };
const somaEventos = l => { const p = l.map(d => PONTOS[d.nivel]?.[d.cod] || 40).sort((a, b) => b - a); return p.length ? limita(p[0] + p.slice(1).reduce((s, x) => s + x * 0.15, 0)) : 0; };

function extremo(c) { // c: previsão de 3 dias de uma cidade
  return [
    [faixa(c.calor, 38, 52), `sensação de até ${nf(c.calor)} °C em ${c.nome}`],
    [0.6 * faixa(-c.frio, 25, 50), `mínima de ${nf(c.frio)} °C em ${c.nome}`],
    [faixa(c.chuva, 50, 200), `${nf(c.chuva)} mm de chuva em um dia em ${c.nome}`],
    [faixa(c.vento, 75, 150), `rajadas de ${nf(c.vento)} km/h em ${c.nome}`],
  ].sort((a, b) => b[0] - a[0])[0];
}

// d: { risco, desastres (ou null sem fonte), tempo: [cidades], ar: [cidades], ucdp }
function alertaPais(d) {
  const v = {}, por = {};
  const n = d.risco.notas;
  if (n.conflito != null) {
    v.paz = mistura([[n.conflito, 60], [n.noticias, 25], [n.politica, 15]]);
    // Mortes chegam com semanas de atraso; as notícias, no mesmo dia. Por isso elas têm piso próprio.
    if (n.noticias != null) v.paz = Math.max(v.paz, n.noticias * 0.6);
    const cr = d.risco.crise;
    if (cr) v.paz = Math.max(v.paz, cr.nivel === 2 ? (cr.total >= 10 ? 85 : 76) : 48);
    if (d.risco.guerra) v.paz = Math.max(v.paz, 84);
    por.paz = cr?.nivel === 2 ? `ação militar noticiada agora: ${cr.total} manchetes de ${cr.veiculos} ${cr.veiculos === 1 ? 'veículo' : 'veículos'}` : cr ? 'sinais de ação militar no noticiário' : d.risco.guerra ? 'guerra em curso' : d.ucdp?.total >= 25 ? `${nf(d.ucdp.total)} mortes em conflitos em 12 meses` : n.noticias >= 45 ? 'noticiário tenso nos últimos 3 dias' : n.conflito >= 25 ? 'violência alta' : 'sem conflito relevante';
  }
  if (d.desastres) {
    const cat = d.desastres.filter(x => !AMBIENTAIS.has(x.cod)), amb = d.desastres.filter(x => AMBIENTAIS.has(x.cod));
    v.catastrofe = somaEventos(cat);
    por.catastrofe = cat.length ? [...new Set(cat.map(x => x.tipo.toLowerCase()))].join(', ') + ' nas últimas 2 semanas' : 'nenhum desastre grave em 2 semanas';
    const ar = d.ar?.length ? d.ar.reduce((s, c) => s + c.pm * c.pop, 0) / d.ar.reduce((s, c) => s + c.pop, 0) : null;
    const notaAr = ar == null ? null : ar <= 50 ? faixa(ar, 10, 50) * 0.45 : 45 + faixa(ar, 50, 200) * 0.55;
    const seca = somaEventos(amb);
    v.ambiente = notaAr == null ? (amb.length ? seca : null) : limita(Math.max(notaAr, seca) + 0.2 * Math.min(notaAr, seca));
    por.ambiente = [amb.length ? [...new Set(amb.map(x => x.tipo.toLowerCase()))].join(' e ') : '', ar == null ? '' : `ar com ${nf(ar)} µg/m³ de partículas finas (a OMS recomenda até 15)`].filter(Boolean).join('; ');
  }
  if (d.tempo?.length) {
    const [p, t] = d.tempo.map(extremo).sort((a, b) => b[0] - a[0])[0];
    v.clima = p; por.clima = p >= CORTES[0] ? t + ', previsão de 3 dias' : 'sem extremo previsto nas principais cidades';
  }
  const l = Object.values(v).filter(x => x != null);
  let geral = l.length >= 2 ? 0.75 * Math.max(...l) + 0.25 * media(l) : null;
  // Os temas calmos não podem esconder uma ação militar ou guerra.
  if (geral != null && (d.risco.guerra || d.risco.crise?.nivel === 2)) geral = Math.max(geral, v.paz >= 82 ? 82 : 66);
  return { geral: grau(geral), valor: geral == null ? null : Math.round(geral), temas: Object.keys(TEMAS).map(id => ({ id, nome: TEMAS[id], grau: grau(v[id] ?? null), valor: v[id] == null ? null : Math.round(v[id]), porque: por[id] || '' })) };
}

const nomeEnso = a => { const f = Math.abs(a); return f < 0.5 ? 'Pacífico neutro, sem El Niño nem La Niña' : `${a > 0 ? 'El Niño' : 'La Niña'} ${f < 1 ? 'fraco' : f < 1.5 ? 'moderado' : f < 2 ? 'forte' : 'muito forte'}`.replace(/(La Niña.*)(o)$/, '$1a'); };

// m: { fichas: Map iso3 -> {risco, alerta}, porIso3, V: id => valor da fonte, historico: { dia: {...} }, dia }
function alertaMundo({ fichas, porIso3, V, historico, dia }) {
  const temas = {}, sob = [...fichas].filter(([c]) => porIso3.get(c).soberano);
  const nome = c => porIso3.get(c).nome;
  const nova = c => { const r = fichas.get(c).risco; return r.crise?.nivel === 2 && !r.guerra ? 1 : 0; }; // novidade aparece antes das guerras longas
  const piores = id => sob.map(([c, f]) => ({ ...f.alerta.temas.find(t => t.id === id), iso3: c, nome: nome(c) })).filter(x => x.grau >= 2).sort((a, b) => (id === 'paz') * (nova(b.iso3) - nova(a.iso3)) || b.valor - a.valor).slice(0, 6).map(({ iso3, nome, grau, porque }) => ({ iso3, nome, grau, porque }));
  const doTema = id => (V('manchetes')?.dados || []).filter(i => TEMA[id].test(i.titulo));
  // Manchetes do último dia somam até 10 pontos nos temas de natureza.
  const puxao = id => Math.min(10, doTema(id).filter(i => i.data > Date.now() - 864e5).length * 2);
  const por = (id, valor, fatos) => { temas[id] = { id, nome: TEMAS[id], valor: valor == null ? null : Math.round(limita(valor)), grau: valor == null ? null : grau(limita(valor)), fatos, paises: piores(id), manchetes: doTema(id).slice(0, 4).map(({ titulo, link, fonte, data }) => ({ titulo, link, fonte, data })) }; };

  // Paz
  const g = V('gdelt')?.dados, u = V('ucdp')?.dados;
  let tensao = null;
  if (g) { const s = Object.values(g).reduce((a, d) => [a[0] + d.t, a[1] + d.n], [0, 0]); if (s[1]) tensao = s[0] / s[1]; }
  if (u) {
    const mortes = Object.values(u).reduce((s, d) => s + d.total, 0), guerras = sob.filter(([, f]) => f.risco.guerra).map(([c]) => nome(c));
    let v = 0.5 * faixa(mortes, 20000, 300000) + 0.5 * faixa(guerras.length, 0, 14);
    const fatos = [`${nf(mortes)} mortes em conflitos em 12 meses`, `${plural(guerras.length, 'país em guerra', 'países em guerra')}`];
    const crises = sob.filter(([, f]) => f.risco.crise?.nivel === 2 && !f.risco.guerra).map(([c]) => nome(c));
    if (crises.length) { v += Math.min(24, crises.length * 12); fatos.unshift(`ação militar noticiada agora em ${crises.slice(0, 5).join(', ')}`); }
    // Compara o noticiário de hoje com a média dos últimos 30 dias registrados pelo painel.
    const ant = Object.entries(historico).filter(([d, h]) => d < dia && h.tensao).sort(([a], [b]) => a < b ? 1 : -1).slice(0, 30).map(([, h]) => h.tensao);
    if (tensao != null && ant.length >= 5) {
      const dif = (tensao / media(ant) - 1) * 100; v += limita(dif, -15, 15);
      fatos.push(Math.abs(dif) < 3 ? 'noticiário tão tenso quanto o normal' : `noticiário ${nf(Math.abs(dif))}% ${dif > 0 ? 'mais' : 'menos'} tenso que a média recente`);
    }
    por('paz', v, fatos);
  } else por('paz', null, []);

  // Catástrofes e meio ambiente
  const des = V('desastres')?.dados;
  if (des) {
    const unicos = new Map(); for (const l of Object.values(des)) for (const e of l) unicos.set(e.link || e.tipo + e.de, e);
    const ev = [...unicos.values()], cat = ev.filter(e => !AMBIENTAIS.has(e.cod)), verm = cat.filter(e => e.nivel === 'vermelho').length;
    por('catastrofe', faixa(verm * 25 + (cat.length - verm) * 7, 0, 100) + puxao('catastrofe'), [cat.length ? plural(cat.length, 'desastre grave', 'desastres graves') + ' em 2 semanas' : 'nenhum desastre grave em 2 semanas', ...(verm ? [plural(verm, 'em alerta vermelho', 'em alerta vermelho')] : [])]);
    const afet = Object.entries(des).filter(([c, l]) => porIso3.get(c)?.soberano && l.some(e => AMBIENTAIS.has(e.cod))).length, ar = V('ar')?.dados;
    const cid = ar ? Object.values(ar).flat() : [], ruins = cid.length ? cid.filter(c => c.pm > 15).length / cid.length * 100 : null;
    por('ambiente', mistura([[ruins == null ? null : faixa(ruins, 10, 85), 50], [faixa(afet, 0, 70), 50]]) + puxao('ambiente'), [`${plural(afet, 'país', 'países')} com seca ou incêndio florestal grave`, ...(ruins == null ? [] : [`${nf(ruins)}% das ${cid.length} cidades medidas com ar acima do limite da OMS`])]);
  } else { por('catastrofe', null, []); por('ambiente', null, []); }

  // Clima
  const t = V('temperatura')?.dados, o = V('enso')?.dados, tp = V('tempo')?.dados, fatos = [];
  let ext = null;
  if (t) fatos.push(`planeta ${nf(t.media12, 2)} °C acima da média de 1951 a 1980 nos últimos 12 meses`);
  if (o) fatos.push(`${nomeEnso(o.anom)} (${o.anom > 0 ? '+' : ''}${nf(o.anom, 1)} °C no Pacífico)`);
  if (tp) { const l = Object.values(tp).flat(), q = l.filter(c => extremo(c)[0] >= 25).length; ext = faixa(q / l.length * 100, 0, 20); fatos.push(`${q} de ${l.length} cidades com tempo severo previsto para 3 dias`); }
  const base = mistura([[t ? faixa(t.media12, 0.3, 1.7) : null, 35], [o ? faixa(Math.abs(o.anom), 0.4, 3) : null, 30], [ext, 35]]);
  por('clima', base == null ? null : base + puxao('clima'), fatos);

  const vs = Object.values(temas).map(x => x.valor).filter(x => x != null);
  const geral = vs.length >= 2 ? 0.5 * Math.max(...vs) + 0.5 * media(vs) : null;
  return { geral: grau(geral), valor: geral == null ? null : Math.round(geral), temas: Object.values(temas), tensao, completo: vs.length === 4 };
}
module.exports = { TEMAS, NIVEIS_ALERTA, grau, alertaPais, alertaMundo, nomeEnso };
