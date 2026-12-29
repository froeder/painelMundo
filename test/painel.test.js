'use strict';
require('./internet-falsa');
const test = require('node:test'), ok = require('node:assert/strict');
const { FONTES, paisesNoTexto, isoPorNome, iso, TENSAO, paises } = require('../lib/fontes');
const { lerCSV, lerRSS } = require('../lib/util');
const { calcular } = require('../lib/risco');

test('CSV com aspas, vírgula e quebra de linha', () => {
  ok.deepEqual([...lerCSV('a,b,c\r\n1,"x ""y"",\nz",\r\n2,,3')], [{ a: '1', b: 'x "y",\nz', c: '' }, { a: '2', b: '', c: '3' }]);
});
test('RSS 2.0, RDF e Atom', () => {
  ok.equal(lerRSS('<item rdf:about="x"><title>A &amp;amp; B</title><link>https://a.b/1</link><dc:date>2026-12-29T10:00:00Z</dc:date></item>')[0].titulo, 'A & B');
  ok.equal(lerRSS('<entry><title>T</title><link rel="alternate" href="https://a.b/?x=1&amp;y=2"/></entry>')[0].link, 'https://a.b/?x=1&y=2');
  ok.equal(lerRSS('<item><title>T</title><link>javascript:alert(1)</link></item>').length, 0);
});
test('nomes de países', () => {
  ok.deepEqual(paisesNoTexto('Sudão do Sul adia eleição'), ['SSD']);
  ok.deepEqual(paisesNoTexto('Guiné-Bissau e Nigéria assinam acordo'), ['GNB', 'NGA']);
  ok.deepEqual(paisesNoTexto('EUA ameaçam Cuba').sort(), ['CUB', 'USA']);
  ok.deepEqual(paisesNoTexto('o peru da ceia'), []);
  for (const [n, c] of [['DR Congo (Zaire)', 'COD'], ['Congo', 'COG'], ['Russia (Soviet Union)', 'RUS'], ['Myanmar (Burma)', 'MMR'], ['Yemen (North Yemen)', 'YEM'], ['Bosnia-Herzegovina', 'BIH'], ['Cambodia (Kampuchea)', 'KHM'], ['Sudan', 'SDN'], ['South Sudan', 'SSD'], ['Guinea', 'GIN'], ['Niger', 'NER'], ['Ivory Coast', 'CIV'], ['United States of America', 'USA'], ['Kingdom of eSwatini (Swaziland)', 'SWZ'], ['Trinidad and Tobago', 'TTO'], ['The Gambia', 'GMB'], ['The Bahamas', 'BHS']]) ok.equal(isoPorNome(n), c, n);
  ok.equal(iso('XKX'), 'UNK'); ok.equal(iso('WLD'), null);
  ok.ok(TENSAO.test('Mísseis atingem a capital')); ok.ok(!TENSAO.test('Festival de música começa hoje'));
});
test('fontes no formato real e calibragem da nota', async () => {
  const v = {};
  for (const [k, f] of Object.entries(FONTES)) v[k] = await f.puxar(v[k]);
  ok.ok(v.ucdp.dados.PSE.total > 1000 && !v.ucdp.dados.ISR, 'Gaza conta para a Palestina');
  ok.equal(v.alertas.dados.CUB.nivel, 3);
  ok.ok(v.desastres.dados.BRA && v.desastres.dados.CHN);
  ok.match(v.bancoMundial.aviso, /SH.MED.PHYS.ZS/);
  ok.equal(Object.keys(v.gdelt.janelas).length, 288);
  const de2 = await FONTES.gdelt.puxar(v.gdelt); ok.ok(Object.keys(de2.janelas).length <= 289);
});
test('nota: sem dados, guerra e alerta', () => {
  ok.equal(calcular({ m: {} }).nota, null);
  const base = { m: { populacao: 1e7, homicidios: 1, estabilidade: 1, leis: 1, governo: 1, voz: 1, inflacao: 2, pibCresc: 2, vida: 82 }, temUcdp: true, temDesastres: true, alerta: { nivel: 1 } };
  ok.equal(calcular(base).nivel, 'estavel');
  ok.equal(calcular({ ...base, alerta: { nivel: 3 } }).nivel, 'elevado');
  ok.ok(calcular({ ...base, ucdp: { total: 20000, estado: 20000, civis: 0, grupos: 0 } }).nota >= 75);
});
test('alerta de 0 a 5', () => {
  const { alertaPais, grau, nomeEnso } = require('../lib/alerta');
  ok.deepEqual([0, 8, 30, 50, 70, 100].map(grau), [0, 1, 2, 3, 4, 5]);
  ok.equal(grau(null), null);
  const calma = { nome: 'X', pop: 1, calor: 25, frio: 10, chuva: 2, vento: 20 }, risco = { notas: { conflito: 3, noticias: 0, politica: 10 }, guerra: false };
  const bom = alertaPais({ risco, desastres: [], tempo: [calma], ar: [{ pm: 6, pop: 1 }] });
  ok.equal(bom.geral, 0);
  const g = alertaPais({ risco: { ...risco, guerra: true }, desastres: [{ cod: 'EQ', tipo: 'Terremoto', nivel: 'vermelho' }], tempo: [{ ...calma, calor: 50 }], ar: [{ pm: 120, pop: 1 }] });
  ok.deepEqual(g.temas.map(t => t.grau), [5, 5, 5, 4]);
  ok.ok(g.geral >= 4);
  ok.equal(alertaPais({ risco: { notas: {} }, desastres: null }).geral, null);
  ok.equal(nomeEnso(2.73), 'El Niño muito forte'); ok.equal(nomeEnso(-0.7), 'La Niña fraca'); ok.match(nomeEnso(0.1), /neutro/);
});
test('alerta mundial lista países pelo nome', () => {
  const { alertaPais, alertaMundo } = require('../lib/alerta'), { porIso3 } = require('../lib/fontes');
  const risco = { notas: { conflito: 90, noticias: 80, politica: 90 }, guerra: true };
  const V = { ucdp: { dados: { SDN: { total: 50000 } } }, desastres: { dados: {} } };
  const m = alertaMundo({ fichas: new Map([['SDN', { risco, alerta: alertaPais({ risco, desastres: [] }) }]]), porIso3, V: k => V[k], historico: {}, dia: '2026-12-29' });
  ok.equal(m.temas[0].paises[0].nome, 'Sudão'); ok.equal(m.completo, false); ok.ok(m.geral >= 0);
});
test('quem sofre a ação militar', () => {
  const { alvosDe } = require('../lib/fontes');
  for (const [t, e] of [
    ['Guterres cobra diálogo após ataque dos EUA a Cuba', 'CUB'], ['EUA bombardeiam Cuba e Trump ameaça derrubar regime comunista na ilha', 'CUB'],
    ['Trump anuncia ataque militar dos Estados Unidos contra Cuba', 'CUB'], ['Reino Unido evita condenar ataque a Cuba', 'CUB'], ['Rússia condena ataque dos EUA a Cuba', 'CUB'],
    ['Lula chama de inaceitável ação militar dos EUA contra Cuba', 'CUB'], ['Protestos em Porto Rico contra o ataque a Cuba', 'CUB'], ['Europa pede moderação após bombardeio em Havana', 'CUB'],
    ['Na ONU, Cuba denuncia “agressão covarde” dos EUA', 'CUB'], ['Israel ataca sul do Líbano', 'LBN'], ['Mísseis russos atingem Kiev', 'UKR'], ['Militares dão golpe de Estado no Níger', 'NER'],
    ['Trump ameaça atacar Cuba', ''], ['EUA podem bombardear o Irã', ''], ['Trump descarta invasão militar em Cuba', ''], ['Sheinbaum não vê sinal de intervenção dos EUA no México', ''],
    ['Lula ataca Trump em discurso', ''], ['Ataque a tiros em Paris deixa dois mortos', ''], ['Ataque em Londres deixa feridos', ''], ['Ataque hacker russo contra a Estônia', ''], ['Cuba acusa EUA de agressão e rompe relações diplomáticas', ''],
    ['Brasil goleia a Argentina', ''], ['Ofensiva diplomática do Brasil na China', ''], ['Julgamento do golpe de Estado no Brasil', ''], ['China sobe tarifa contra os EUA', ''],
  ]) { const r = alvosDe(t).join(); ok.equal(r, e, t); }
});
test('ação militar noticiada muda o nível mesmo sem mortes registradas', () => {
  const { avaliar } = require('../lib/crise'), { alertaPais } = require('../lib/alerta');
  const n = (q, v) => Array.from({ length: q }, (_, i) => ({ titulo: 't' + i, fonte: 'v' + i % v, link: 'https://x/' + i, data: Date.now() - i * 1e6 }));
  ok.equal(avaliar(n(1, 1)), null); ok.equal(avaliar(n(3, 1)).nivel, 1); ok.equal(avaliar(n(3, 2)).nivel, 2);
  ok.equal(avaliar(n(3, 1), { n: 400, x: 80 }).nivel, 2); ok.equal(avaliar([], { n: 90000, x: 200 }), null);
  ok.equal(avaliar(n(9, 3).map(i => ({ ...i, data: Date.now() - 6 * 864e5 }))), null);
  const base = { m: { populacao: 1.1e7, homicidios: 4, estabilidade: .1, leis: -.5, governo: -.5, voz: -1.5, vida: 78 }, temUcdp: true, temDesastres: true, alerta: { nivel: 3 } };
  const calma = { nome: 'Havana', pop: 1, calor: 30, frio: 20, chuva: 2, vento: 20 };
  const a = crise => { const risco = calcular({ ...base, crise }); return [risco, alertaPais({ risco, desastres: [], tempo: [calma], ar: [{ pm: 8, pop: 1 }] })]; };
  ok.ok(a(null)[1].geral <= 2);
  const [r, al] = a(avaliar(n(4, 2))); ok.equal(r.nivel, 'critico'); ok.equal(al.temas[0].grau, 4); ok.equal(al.geral, 4);
  ok.equal(a(avaliar(n(12, 3)))[1].geral, 5);
});
test('manchetes por tema', () => {
  const { TEMA } = require('../lib/fontes');
  ok.ok(TEMA.catastrofe.test('Furacão atinge a costa')); ok.ok(TEMA.ambiente.test('Desmatamento cai na Amazônia')); ok.ok(TEMA.clima.test('Onda de calor bate recorde')); ok.ok(!TEMA.clima.test('Clima tenso no Senado'));
});
test('cadastro', () => { ok.ok(paises.filter(p => p.onu).length === 193); });
