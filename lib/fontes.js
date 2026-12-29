'use strict';
const { baixar, lerCSV, abrirZip, lerRSS, espera } = require('./util');
const metricas = require('./metricas');
const { alvos } = require('./crise');
const paises = require('../data/paises.json');
const cidades = require('../data/cidades.json');

const porIso3 = new Map(paises.map(p => [p.iso3, p]));
const porIso2 = new Map(paises.map(p => [p.iso2, p.iso3]));
const porFips = new Map(paises.flatMap(p => p.fips.map(f => [f, p.iso3])));
const ALIAS = { XKX: 'UNK', UVK: 'UNK', XKO: 'UNK', WBG: 'PSE', XK: 'UNK' };
const iso = c => { c = ALIAS[c] || c; return porIso3.has(c) ? c : porIso2.get(c) || null; };

const chave = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/\(.*?\)/g, '').replace(/^the /, '').replace(/[^a-z]/g, '');
const porNomeEn = new Map();
for (const p of [...paises].sort((a, b) => a.soberano - b.soberano)) for (const n of p.nomesEn) if (chave(n)) porNomeEn.set(chave(n), p.iso3);
for (const p of paises) porNomeEn.set(chave(p.en), p.iso3);
// Nomes históricos usados pela UCDP e pelo Departamento de Estado
for (const [n, i] of Object.entries({ 'DR Congo': 'COD', 'Democratic Republic of the Congo': 'COD', Congo: 'COG', 'Republic of the Congo': 'COG', 'Bosnia-Herzegovina': 'BIH', Burma: 'MMR', Myanmar: 'MMR', 'Ivory Coast': 'CIV', "Cote d'Ivoire": 'CIV', Turkey: 'TUR', Macedonia: 'MKD', 'North Macedonia': 'MKD', Swaziland: 'SWZ', 'Kingdom of eSwatini': 'SWZ', 'United States of America': 'USA', Serbia: 'SRB', 'Israel, the West Bank and Gaza': 'ISR', 'Mainland China': 'CHN', 'Czech Republic': 'CZE', Yemen: 'YEM' })) porNomeEn.set(chave(n), i);
const isoPorNome = n => porNomeEn.get(chave(n)) || null;

// ---------- Banco Mundial: valor mais recente de cada indicador ----------
async function bancoMundial() {
  const dados = {}, falhas = [];
  for (const m of metricas.filter(m => m.wb)) {
    try {
      const r = await baixar(`https://api.worldbank.org/v2/country/all/indicator/${m.wb}?format=json&per_page=400&mrnev=1&source=${m.base || 2}`);
      if (!Array.isArray(r?.[1])) throw new Error(r?.[0]?.message?.[0]?.value || 'resposta sem dados');
      const s = dados[m.id] = {};
      for (const l of r[1]) { const c = iso(l.countryiso3code || l.country?.id); if (c && Number.isFinite(l.value)) s[c] = [l.value, +l.date]; }
    } catch (e) { falhas.push(`${m.wb}: ${e.message}`); }
    await espera(250);
  }
  if (!Object.keys(dados).length) throw new Error(falhas[0]);
  return { dados, aviso: falhas.join('; ') };
}

// ---------- FMI: séries com projeções ----------
async function fmi() {
  const dados = {}, falhas = [];
  for (const m of metricas.filter(m => m.fmi)) {
    try {
      const r = await baixar(`https://www.imf.org/external/datamapper/api/v1/${m.fmi}`);
      const v = r?.values?.[m.fmi];
      if (!v) throw new Error('resposta sem dados');
      const s = dados[m.id] = {};
      for (const [cod, serie] of Object.entries(v)) {
        const c = iso(cod); if (!c) continue;
        const l = Object.entries(serie).map(([a, x]) => [+a, x * (m.fator || 1)]).filter(([a, x]) => a >= 2000 && Number.isFinite(x)).sort((a, b) => a[0] - b[0]);
        if (l.length) s[c] = l;
      }
    } catch (e) { falhas.push(`${m.fmi}: ${e.message}`); }
    await espera(500);
  }
  if (!Object.keys(dados).length) throw new Error(falhas[0]);
  return { dados, aviso: falhas.join('; ') };
}

// ---------- UCDP: mortes em conflitos nos últimos 12 meses com dados ----------
const TIPOS = { 1: 'estado', 2: 'grupos', 3: 'civis' };
async function ucdp() {
  const base = 'https://ucdp.uu.se/downloads/';
  const html = await baixar(base, { tipo: 'texto' });
  const anoMin = new Date().getUTCFullYear() % 100 - 1;
  const urls = [...new Set([...html.matchAll(/["'(]([^"'()\s]*candidateged\/GEDEvent_v(\d+)_[\d_]+\.csv)/gi)].filter(m => +m[2] >= anoMin).map(m => new URL(m[1], base).href))];
  if (!urls.length) throw new Error('lista de arquivos não encontrada na página da UCDP');
  const vistos = new Set(), eventos = [];
  let ultimo = 0; const falhas = [];
  for (const u of urls) {
    try {
      const b = await baixar(u, { tipo: 'buffer', timeout: 180000 });
      for (const l of lerCSV(b.toString('utf8'))) {
        if (vistos.has(l.id)) continue;
        vistos.add(l.id);
        const c = l.country === 'Israel' && /gaza|west bank/i.test(l.adm_1 + ' ' + l.where_coordinates) ? 'PSE' : isoPorNome(l.country);
        const t = Date.parse((l.date_start || '').slice(0, 10)), n = +l.best;
        if (!c || !Number.isFinite(t) || !Number.isFinite(n)) continue;
        if (t > ultimo) ultimo = t;
        eventos.push([c, t, n, TIPOS[l.type_of_violence] || 'estado', String(l.dyad_name || l.conflict_name || '')]);
      }
    } catch (e) { falhas.push(`${u.split('/').pop()}: ${e.message}`); }
  }
  if (!eventos.length) throw new Error(falhas[0] || 'nenhum evento lido');
  const corte = ultimo - 365 * 864e5, dados = {};
  for (const [c, t, n, tipo, par] of eventos) {
    if (t <= corte) continue;
    const d = dados[c] ||= { total: 0, eventos: 0, estado: 0, grupos: 0, civis: 0, meses: {}, pares: {} };
    d.total += n; d.eventos++; d[tipo] += n;
    const mes = new Date(t).toISOString().slice(0, 7);
    d.meses[mes] = (d.meses[mes] || 0) + n;
    if (par && !/^XXX/.test(par)) d.pares[par] = (d.pares[par] || 0) + n;
  }
  for (const d of Object.values(dados)) d.pares = Object.entries(d.pares).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { dados, ate: new Date(ultimo).toISOString().slice(0, 10), aviso: falhas.join('; ') };
}

// ---------- Alertas de viagem (Departamento de Estado dos EUA) ----------
async function alertas() {
  const xml = await baixar('https://travel.state.gov/_res/rss/TAsTWs.xml', { tipo: 'texto' });
  const dados = {};
  for (const i of lerRSS(xml)) {
    const m = i.titulo.match(/^(.*?)\s*[-–—]\s*Level\s*([1-4])/i); if (!m) continue;
    const c = iso((i.link.match(/destination\.([a-z]{3})\.html/i)?.[1] || '').toUpperCase()) || isoPorNome(m[1].replace(/ Travel Advisory$/i, ''));
    if (c) dados[c] = { nivel: +m[2], data: i.data, link: i.link };
  }
  if (!Object.keys(dados).length) throw new Error('nenhum alerta reconhecido');
  return { dados };
}

// ---------- GDACS: desastres naturais ----------
const DESASTRE = { EQ: 'Terremoto', TC: 'Ciclone', FL: 'Enchente', VO: 'Vulcão', DR: 'Seca', WF: 'Incêndio florestal' };
async function desastres() {
  const dia = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const r = await baixar(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&alertlevel=red;orange&fromdate=${dia(-14)}&todate=${dia(1)}`);
  if (!Array.isArray(r?.features)) throw new Error('resposta sem dados');
  const dados = {};
  for (const { properties: p } of r.features) {
    const cs = new Set([...(p.affectedcountries || []).map(a => iso(a.iso3)), iso(p.iso3)].filter(Boolean));
    for (const c of cs) (dados[c] ||= []).push({ tipo: DESASTRE[p.eventtype] || p.eventtype, cod: p.eventtype, nivel: /red/i.test(p.alertlevel) ? 'vermelho' : 'laranja', de: p.fromdate?.slice(0, 10), ate: p.todate?.slice(0, 10), detalhe: p.severitydata?.severitytext || '', link: p.url?.report || '' });
  }
  return { dados };
}

async function cambio() {
  const r = await baixar('https://open.er-api.com/v6/latest/USD');
  if (!r?.rates?.BRL) throw new Error('resposta sem dados');
  return { dados: r.rates, data: r.time_last_update_unix * 1000 };
}

// ---------- Open-Meteo: tempo dos próximos 3 dias e qualidade do ar nas principais cidades ----------
async function porCidade(url, extrair) {
  const dados = {}; let falhas = 0, erro;
  for (let i = 0; i < cidades.length; i += 80) {
    const lote = cidades.slice(i, i + 80);
    try {
      const r = await baixar(`${url}&latitude=${lote.map(c => c[2]).join()}&longitude=${lote.map(c => c[3]).join()}&timezone=GMT`);
      const l = Array.isArray(r) ? r : [r];
      if (l.length !== lote.length) throw new Error('resposta incompleta');
      l.forEach((x, k) => { const [iso3, nome, , , pop] = lote[k], v = extrair(x); if (v) (dados[iso3] ||= []).push({ nome, pop: pop || 1, ...v }); });
    } catch (e) { falhas++; erro = e; }
    await espera(1500);
  }
  if (!Object.keys(dados).length) throw erro || new Error('resposta sem dados');
  return { dados, aviso: falhas ? `${falhas} grupos de cidades não responderam` : '' };
}
const tempo = () => porCidade('https://api.open-meteo.com/v1/forecast?daily=apparent_temperature_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max&forecast_days=3', ({ daily: d }) => {
  const max = l => Math.max(...(l || []).filter(Number.isFinite)), v = { calor: max(d?.apparent_temperature_max), frio: -max((d?.temperature_2m_min || []).map(x => x == null ? null : -x)), chuva: max(d?.precipitation_sum), vento: max(d?.wind_gusts_10m_max) };
  return Object.values(v).every(Number.isFinite) ? v : null;
});
const ar = () => porCidade('https://air-quality-api.open-meteo.com/v1/air-quality?hourly=pm2_5&past_days=1&forecast_days=1', ({ hourly: h }) => {
  const agora = new Date().toISOString().slice(0, 13), l = (h?.pm2_5 || []).filter((x, i) => Number.isFinite(x) && h.time[i].slice(0, 13) <= agora).slice(-24);
  return l.length >= 6 ? { pm: +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1) } : null;
});

// ---------- Clima do planeta ----------
async function enso() { // NOAA: anomalia do Pacífico equatorial (índice ONI), média de 3 meses
  const l = (await baixar('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt', { tipo: 'texto' })).trim().split('\n').pop().trim().split(/\s+/);
  if (l.length !== 4 || !Number.isFinite(+l[3])) throw new Error('formato inesperado');
  return { dados: { trimestre: l[0], ano: +l[1], anom: +l[3] } };
}
async function temperatura() { // NASA GISTEMP: anomalia mensal em relação a 1951-1980
  const v = [];
  for (const l of (await baixar('https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv', { tipo: 'texto' })).split('\n')) {
    const c = l.split(','); if (!/^\d{4}$/.test(c[0])) continue;
    for (let m = 1; m <= 12; m++) if (c[m] && Number.isFinite(+c[m])) v.push([`${c[0]}-${String(m).padStart(2, '0')}`, +c[m]]);
  }
  if (v.length < 12) throw new Error('formato inesperado');
  const u = v.slice(-12);
  return { dados: { ate: u[11][0], ultimo: u[11][1], media12: u.reduce((s, x) => s + x[1], 0) / 12 } };
}

// ---------- GDELT: eventos noticiados no mundo, de 15 em 15 minutos ----------
// Peso de cada tipo de evento (código CAMEO) na tensão do noticiário.
const PESO = { 13: 0.6, 14: 0.6, 15: 1, 16: 0.4, 17: 0.35, 18: 0.9, 19: 1, 20: 1 };
const JANELA = 72 * 3600e3, PASSO = 15 * 60e3;
const carimbo = t => new Date(t).toISOString().replace(/\D/g, '').slice(0, 14);
function lerGdelt(txt) {
  const r = {};
  for (const linha of txt.split('\n')) {
    const c = linha.split('\t'); if (c.length < 61) continue;
    const pais = porFips.get(c[53]); if (!pais) continue;
    const raiz = +c[28], peso = PESO[raiz] || 0;
    const d = r[pais] ||= { n: 0, t: 0, tom: 0, x: 0, r: {} };
    d.n++; if (/^(19|20)/.test(c[26]) && iso(c[17]) === pais && c[7] && iso(c[7]) && iso(c[7]) !== pais) d.x++; d.t += peso; d.tom += +c[34] || 0;
    if (peso) d.r[raiz] = (d.r[raiz] || 0) + 1;
  }
  return r;
}
async function gdelt(anterior) {
  const janelas = { ...(anterior?.versao === 2 && anterior.janelas) };
  const txt = await baixar('http://data.gdeltproject.org/gdeltv2/lastupdate.txt', { tipo: 'texto' });
  const m = txt.match(/(\d{14})\.export\.CSV\.zip/); if (!m) throw new Error('índice da GDELT inválido');
  const s = m[1], fim = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
  const faltam = [];
  for (let t = fim; t > fim - JANELA; t -= PASSO) if (!(carimbo(t) in janelas)) faltam.push(t);
  let falhas = 0;
  const um = async () => {
    for (let t; (t = faltam.shift()) !== undefined;) {
      const k = carimbo(t);
      try { janelas[k] = lerGdelt(abrirZip(await baixar(`http://data.gdeltproject.org/gdeltv2/${k}.export.CSV.zip`, { tipo: 'buffer' })).toString('utf8')); }
      catch (e) { if (e.status === 404 && t < fim - 3600e3) janelas[k] = {}; else falhas++; }
    }
  };
  await Promise.all([um(), um(), um()]);
  const corte = carimbo(fim - JANELA);
  for (const k of Object.keys(janelas)) if (k <= corte) delete janelas[k];
  const dados = {};
  for (const j of Object.values(janelas)) for (const [c, d] of Object.entries(j)) {
    const a = dados[c] ||= { n: 0, t: 0, tom: 0, x: 0, r: {} };
    a.n += d.n; a.x += d.x || 0; a.t += d.t; a.tom += d.tom;
    for (const [k, v] of Object.entries(d.r)) a.r[k] = (a.r[k] || 0) + v;
  }
  if (!Object.keys(dados).length) throw new Error('nenhum arquivo da GDELT foi lido');
  return { versao: 2, dados, janelas, aviso: falhas ? `${falhas} arquivos de 15 min não baixaram; nova tentativa no próximo ciclo` : '' };
}

// ---------- Manchetes em português (RSS público dos veículos) ----------
const FEEDS = (process.env.FEEDS || [
  'Agência Brasil|https://agenciabrasil.ebc.com.br/rss/internacional/feed.xml',
  'Gazeta do Povo|https://www.gazetadopovo.com.br/feed/rss/mundo.xml',
  'BBC Brasil|https://feeds.bbci.co.uk/portuguese/rss.xml',
  'G1|https://g1.globo.com/rss/g1/mundo/',
  'DW Brasil|https://rss.dw.com/rdf/rss-br-all',
  'RFI|https://www.rfi.fr/br/mundo/rss',
  'ONU News|https://news.un.org/feed/subscribe/pt/news/all/rss.xml',
  'CNN Brasil|https://www.cnnbrasil.com.br/internacional/feed/',
].join(',')).split(',').map(s => s.trim().split('|')).filter(f => f[1]);

const NOMES = { USA: ['Estados Unidos', 'EUA', 'Washington', 'Casa Branca', 'Trump'], GBR: ['Reino Unido', 'Inglaterra', 'Londres'], CUB: ['Havana'], UKR: ['Kiev', 'Zelensky'], RUS: ['Moscou', 'Putin', 'Kremlin'], CHN: ['Pequim'], IRN: ['Teerã'], VEN: ['Caracas'], PSE: ['Gaza', 'Cisjordânia', 'Hamas'], ISR: ['Netanyahu', 'Tel Aviv'], LBN: ['Beirute', 'Hezbollah'], SYR: ['Damasco'], AFG: ['Cabul', 'Talibã'], YEM: ['houthis', 'Houthis'], COD: ['República Democrática do Congo', 'RDC'], NLD: ['Holanda'], CZE: ['República Tcheca'], BFA: ['Burkina Faso'], BHR: ['Bahrein'], MMR: ['Myanmar', 'Birmânia'], SGP: ['Cingapura'], BLR: ['Belarus'], KEN: ['Quênia'], FRA: ['Paris', 'Macron'], ARG: ['Milei'], DJI: ['Djibouti'], ZWE: ['Zimbabwe'], TWN: ['Taipé'], TLS: ['Timor Leste'] };
const listaNomes = paises.flatMap(p => [p.nome, ...(NOMES[p.iso3] || [])].map(n => [n, p.iso3])).sort((a, b) => b[0].length - a[0].length);
const mapaNomes = new Map(listaNomes);
const reNomes = new RegExp('(?<![\\p{L}\\p{N}-])(' + listaNomes.map(([n]) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![\\p{L}\\p{N}])', 'gu');
// O nome mais longo vence: "Sudão do Sul" não conta como "Sudão".
const alvosDe = t => alvos(t, reNomes, mapaNomes);
const paisesNoTexto = t => [...new Set([...t.matchAll(reNomes)].map(m => mapaNomes.get(m[1])))];
const TENSAO = /\b(guerra|ataques?|atacad\w*|bombarde\w*|m[íi]sse\w*|drones?|mort[oea]s?|matou|invas[ãa]o|invadi\w*|interven[çc][ãa]o|bloqueio|golpe|san[çc][õo]es|amea[çc]\w*|conflito\w*|confronto\w*|protestos?|crise|terroris\w*|atentado\w*|sequestr\w*|ref[ée]ns?|fome|apag[ãa]o|colapso|massacre|cessar-fogo|militar\w*|tropas|nuclear\w*|explos[ãa]o|explos[õo]es|emerg[êe]ncia|estado de s[íi]tio)(?![\p{L}])/iu;

// Manchetes por tema, para o alerta global.
const TEMA = {
  paz: /(?<!\p{L})(guerra|ataques?|bombarde\p{L}*|m[íi]sse\p{L}*|drones?|invas[ãa]o|cessar-fogo|tropas|conflitos?|ref[ée]ns?|acordo de paz|atentados?|nuclear\p{L}*|interven[çc][ãa]o militar)(?!\p{L})/iu,
  catastrofe: /(?<!\p{L})(terremotos?|tsunamis?|furac[ãa]o|furac[õo]es|ciclones?|tuf[ãa]o|tuf[õo]es|tornados?|enchentes?|inunda[çc]\p{L}*|deslizamentos?|vulc[ãa]o|erup[çc][ãa]o|desastres? natura\p{L}*|cat[áa]strofes?)(?!\p{L})/iu,
  clima: /(?<!\p{L})(clim[áa]tic\p{L}*|aquecimento global|ondas? de calor|ondas? de frio|calor extremo|frio extremo|nevascas?|tempestades?|temporal|temporais|el ni[ñn]o|la ni[ñn]a|recorde de calor)(?!\p{L})/iu,
  ambiente: /(?<!\p{L})(desmatamento|inc[êe]ndios? florestal|inc[êe]ndios? florestais|queimadas?|polui[çc][ãa]o|secas?|estiagem|biodiversidade|extin[çc][ãa]o|derramamento de [óo]leo|vazamento de [óo]leo|meio ambiente|amaz[ôo]nia|emiss[õo]es)(?!\p{L})/iu,
};
async function manchetes(anterior) {
  const itens = new Map((anterior?.dados || []).map(i => [i.link, i])), feeds = {};
  await Promise.all(FEEDS.map(async ([nome, url]) => {
    try {
      const l = lerRSS(await baixar(url, { tipo: 'texto', timeout: 20000 }));
      if (!l.length) throw new Error('nenhum item');
      feeds[nome] = `ok (${l.length})`;
      for (const i of l) {
        const p = paisesNoTexto(i.titulo + ' . ' + i.resumo);
        if (p.length || Object.values(TEMA).some(t => t.test(i.titulo))) itens.set(i.link, { titulo: i.titulo, link: i.link, data: i.data || itens.get(i.link)?.data || Date.now(), fonte: nome, paises: p, tenso: TENSAO.test(i.titulo) });
      }
    } catch (e) { feeds[nome] = 'falhou: ' + e.message; }
  }));
  const ok = Object.values(feeds).filter(v => v.startsWith('ok')).length;
  if (!ok) throw new Error('nenhum veículo respondeu');
  const corte = Date.now() - 7 * 864e5;
  return { versao: 2, dados: [...itens.values()].filter(i => i.data > corte).map(i => ({ ...i, alvos: alvosDe(i.titulo) })).sort((a, b) => b.data - a.data).slice(0, 3000), feeds, aviso: Object.entries(feeds).filter(([, v]) => !v.startsWith('ok')).map(([k, v]) => `${k} ${v}`).join('; ') };
}

// Busca sob demanda, quando os veículos em português não citaram o país.
let fila = Promise.resolve();
function buscarGdelt(nomeEn) {
  const vez = fila.then(async () => {
    const q = encodeURIComponent(`"${nomeEn}" (sourcelang:portuguese OR sourcelang:spanish OR sourcelang:english)`);
    const r = await baixar(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&format=json&maxrecords=20&timespan=5d&sort=hybridrel`, { timeout: 20000, tentativas: 1 });
    return (r.articles || []).filter(a => /^https?:\/\//.test(a.url)).map(a => ({ titulo: a.title, link: a.url, fonte: a.domain, data: Date.parse(String(a.seendate).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')) || null }));
  });
  fila = vez.catch(() => {}).then(() => espera(5500)); // a GDELT aceita 1 consulta a cada 5 s
  return vez;
}

const H = 3600e3;
const FONTES = {
  bancoMundial: { nome: 'Banco Mundial', cada: 7 * 24 * H, puxar: bancoMundial, site: 'https://data.worldbank.org' },
  fmi: { nome: 'FMI', cada: 7 * 24 * H, puxar: fmi, site: 'https://www.imf.org/external/datamapper' },
  ucdp: { nome: 'UCDP (conflitos armados)', cada: 24 * H, puxar: ucdp, site: 'https://ucdp.uu.se' },
  alertas: { nome: 'Alertas de viagem dos EUA', cada: 6 * H, puxar: alertas, site: 'https://travel.state.gov' },
  desastres: { nome: 'GDACS (desastres)', cada: 2 * H, puxar: desastres, site: 'https://www.gdacs.org' },
  cambio: { nome: 'Câmbio', cada: 12 * H, puxar: cambio, site: 'https://www.exchangerate-api.com' },
  tempo: { nome: 'Open-Meteo (previsão do tempo)', cada: 6 * H, puxar: tempo, site: 'https://open-meteo.com' },
  ar: { nome: 'Open-Meteo e Copernicus (qualidade do ar)', cada: 12 * H, puxar: ar, site: 'https://open-meteo.com/en/docs/air-quality-api' },
  enso: { nome: 'NOAA (El Niño e La Niña)', cada: 24 * H, puxar: enso, site: 'https://www.cpc.ncep.noaa.gov' },
  temperatura: { nome: 'NASA (temperatura do planeta)', cada: 24 * H, puxar: temperatura, site: 'https://data.giss.nasa.gov/gistemp/' },
  gdelt: { versao: 2, nome: 'GDELT (eventos noticiados)', cada: H / 4, puxar: gdelt, site: 'https://www.gdeltproject.org' },
  manchetes: { versao: 2, nome: 'Manchetes em português', cada: H / 4, puxar: manchetes },
};
module.exports = { FONTES, paises, porIso3, iso, isoPorNome, paisesNoTexto, alvosDe, TENSAO, TEMA, lerGdelt, buscarGdelt };
