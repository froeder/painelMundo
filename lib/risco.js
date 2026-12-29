'use strict';
const { limita, faixa } = require('./util');

// Peso de cada pilar na nota. Pilar sem dado sai da conta e os outros são reponderados.
const PILARES = {
  conflito: { nome: 'Conflitos e violência', peso: 25 },
  politica: { nome: 'Estabilidade política', peso: 20 },
  noticias: { nome: 'Tensão no noticiário', peso: 15 },
  viagem: { nome: 'Alerta de viagem', peso: 15 },
  economia: { nome: 'Economia', peso: 15 },
  humano: { nome: 'Condições de vida e desastres', peso: 10 },
};
const NIVEIS = [
  { id: 'estavel', nome: 'Estável', ate: 25 }, { id: 'atencao', nome: 'Atenção', ate: 45 },
  { id: 'elevado', nome: 'Risco elevado', ate: 65 }, { id: 'critico', nome: 'Risco crítico', ate: 101 },
];
const nivel = n => n == null ? null : NIVEIS.find(x => n < x.ate).id;
const fmt = (n, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });

function media(pares) {
  let s = 0, p = 0;
  for (const [v, peso] of pares) if (v != null) { s += v * peso; p += peso; }
  return p ? s / p : null;
}

const EVENTOS = { 13: 'ameaças', 14: 'protestos', 15: 'demonstrações de força militar', 16: 'rompimento de relações', 17: 'coerção e prisões', 18: 'agressões', 19: 'combates', 20: 'violência em massa' };

// Tensão relativa ao mundo: 0 na mediana dos países, 100 no topo (percentil 97).
function reguaNoticias(gdelt) {
  const v = Object.values(gdelt || {}).filter(d => d.n >= 40).map(d => d.t / d.n).sort((a, b) => a - b);
  if (v.length < 20) return null;
  const q = p => v[Math.floor((v.length - 1) * p)];
  return { meio: q(0.5), topo: Math.max(q(0.97), q(0.5) + 0.05) };
}

// f: { m: valores das métricas, ucdp, alerta, desastres, gdelt, manchetes }
function calcular(f, regua) {
  const m = f.m, notas = {}, porque = [], crise = f.crise || null;
  const motivo = (peso, texto) => porque.push({ peso, texto });

  // Conflitos: mortes em números absolutos e por habitante. Violência entre grupos (cartéis, gangues) pesa 30%.
  let guerra = false, conf = null;
  if (f.temUcdp) {
    conf = 0;
    if (f.ucdp) {
      const u = f.ucdp, efetivo = u.estado + u.civis + 0.3 * u.grupos, pc = m.populacao ? efetivo / m.populacao * 1e5 : 0;
      conf = limita(50 * Math.log10(efetivo + 1) / 4, 0, 50) + limita(50 * Math.log10(1 + 10 * pc) / 2, 0, 50);
      guerra = u.estado + u.civis >= 10000 || (u.estado + u.civis >= 1000 && pc >= 1);
      if (u.total >= 25) motivo(conf, `${fmt(u.total, 0)} mortes em conflitos em 12 meses`);
    }
  }
  const hom = m.homicidios == null ? null : 0.7 * faixa(m.homicidios, 2, 40);
  if (hom > 25) motivo(hom, `${fmt(m.homicidios)} homicídios por 100 mil habitantes`);
  notas.conflito = conf == null && hom == null ? null : Math.max(conf || 0, hom || 0);

  const g = v => v == null ? null : faixa(v, 1.2, -2.2);
  notas.politica = media([[g(m.estabilidade), 50], [g(m.leis), 20], [g(m.governo), 15], [g(m.voz), 15]]);
  if (notas.politica >= 60) motivo(notas.politica * 0.8, 'instituições frágeis e instabilidade política');

  let nt = null;
  if (f.gdelt && regua) {
    const d = f.gdelt, conf2 = d.n / (d.n + 40);
    nt = faixa(d.t / d.n, regua.meio, regua.topo) * conf2;
  }
  if (f.manchetes?.total >= 3) {
    const { total, tensas } = f.manchetes, h = 80 * (tensas / total) * total / (total + 5);
    nt = Math.max(nt || 0, h);
    if (h >= 35) motivo(h, `${tensas} de ${total} manchetes da semana falam de crise ou conflito`);
  }
  if (crise) {
    nt = Math.max(nt || 0, crise.nivel === 2 ? 95 : 70);
    motivo(crise.nivel === 2 ? 200 : 90, crise.total ? `ação militar noticiada agora (${crise.total} manchetes de ${crise.veiculos} ${crise.veiculos === 1 ? 'veículo' : 'veículos'})` : 'imprensa mundial relata ataques vindos de outro país');
  }
  notas.noticias = nt;
  if (nt >= 45 && f.gdelt) {
    const top = Object.entries(f.gdelt.r).sort((a, b) => b[1] * 1 - a[1] * 1).slice(0, 2).map(([k]) => EVENTOS[k]);
    if (top.length) motivo(nt * 0.9, `noticiário carregado de ${top.join(' e ')}`);
  }

  notas.viagem = f.alerta ? [0, 0, 25, 65, 100][f.alerta.nivel] : null;
  if (f.alerta?.nivel >= 3) motivo(f.alerta.nivel === 4 ? 85 : 60, f.alerta.nivel === 4 ? 'EUA recomendam não viajar (nível 4)' : 'EUA recomendam reconsiderar viagem (nível 3)');

  const inf = m.inflacao == null ? null : m.inflacao <= 10 ? faixa(m.inflacao, 3, 10) * 0.35 : 35 + faixa(m.inflacao, 10, 80) * 0.65;
  const cres = m.pibCresc == null ? null : faixa(m.pibCresc, 2, -6);
  const div = m.divida == null ? null : faixa(m.divida, 60, 160);
  const des = m.desemprego == null ? null : faixa(m.desemprego, 5, 25);
  // Só avalia a economia se houver ao menos inflação ou crescimento.
  notas.economia = inf == null && cres == null ? null : media([[inf, 35], [cres, 25], [div, 25], [des, 15]]);
  if (inf >= 40) motivo(inf, `inflação de ${fmt(m.inflacao)}% ao ano`);
  if (cres >= 37) motivo(cres, `economia encolhendo ${fmt(Math.abs(m.pibCresc))}%`);
  if (div >= 50) motivo(div * 0.6, `dívida pública de ${fmt(m.divida, 0)}% do PIB`);

  const vida = media([[m.desnutricao == null ? null : faixa(m.desnutricao, 4, 35), 50], [m.vida == null ? null : faixa(m.vida, 78, 54), 50]]);
  const des2 = f.temDesastres ? limita((f.desastres || []).reduce((s, d) => s + (d.nivel === 'vermelho' ? 60 : 25) * (d.cod === 'DR' ? 0.4 : 1), 0)) : null;
  notas.humano = vida == null && des2 == null ? null : limita((vida || 0) + 0.5 * (des2 || 0));
  if (m.desnutricao >= 20) motivo(faixa(m.desnutricao, 4, 35), `${fmt(m.desnutricao, 0)}% da população subnutrida`);
  for (const d of f.desastres || []) if (d.cod !== 'DR') motivo(d.nivel === 'vermelho' ? 70 : 35, `${d.tipo.toLowerCase()} recente (alerta ${d.nivel})`);

  const tem = Object.keys(PILARES).filter(k => notas[k] != null);
  // Exige base mínima: pelo menos 3 pilares e um deles sobre segurança ou política.
  if (tem.length < 3 || (hom == null && notas.politica == null && notas.viagem == null)) return { nota: null, nivel: null, guerra, crise, notas, porque: [], pisos: [] };
  let nota = media(tem.map(k => [notas[k], PILARES[k].peso]));

  // Pisos: a média não pode esconder uma situação grave.
  const pisos = [];
  const piso = (v, texto) => { if (nota < v) pisos.push([v, texto]); };
  if (crise?.nivel === 2) piso(80, 'ação militar em andamento no noticiário');
  if (crise?.nivel === 1) piso(50, 'sinais de ação militar no noticiário');
  if (guerra) piso(75, 'guerra em curso');
  if (f.alerta?.nivel === 4) piso(65, 'alerta de viagem máximo');
  if (f.alerta?.nivel === 3) piso(45, 'alerta de viagem nível 3');
  if (notas.noticias >= 65 && (f.alerta?.nivel >= 3 || conf >= 45)) piso(66, 'noticiário em escalada somado a outro sinal de risco');
  if (pisos.length) nota = Math.max(...pisos.map(p => p[0]));
  nota = Math.round(nota);
  return { nota, nivel: nivel(nota), guerra, crise, notas: Object.fromEntries(Object.entries(notas).map(([k, v]) => [k, v == null ? null : Math.round(v)])), porque: porque.sort((a, b) => b.peso - a.peso).slice(0, 5).map(p => p.texto), pisos: pisos.sort((a, b) => b[0] - a[0]).slice(0, 1).map(p => p[1]) };
}
module.exports = { PILARES, NIVEIS, EVENTOS, nivel, calcular, reguaNoticias };
