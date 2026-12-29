'use strict';
// Substitui o fetch por respostas INVENTADAS no mesmo formato das fontes reais.
// Uso manual: node --require ./test/internet-falsa.js server.js
const zlib = require('node:zlib');
const paises = require('../data/paises.json');
const metricas = require('../lib/metricas');
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt()) >>> 0; return (h % 1000) / 1000; };
const REAIS = { // ordem de grandeza plausível, só para conferir a calibragem
  BRA: { populacao: 212e6, inflacao: 5, pibCresc: 2.3, divida: 93, desemprego: 6, homicidios: 20, estabilidade: -.45, leis: -.3, governo: -.3, voz: .4, vida: 76, desnutricao: 3 },
  CHE: { populacao: 9e6, inflacao: .5, pibCresc: 1.2, divida: 37, desemprego: 2.8, homicidios: .6, estabilidade: 1.05, leis: 1.7, governo: 1.9, voz: 1.6, vida: 84, desnutricao: 2.5 },
  UKR: { populacao: 38e6, inflacao: 12, pibCresc: 2, divida: 109, desemprego: 12, homicidios: 4, estabilidade: -1.8, leis: -.8, governo: -.5, voz: 0, vida: 73, desnutricao: 6 },
  SDN: { populacao: 50e6, inflacao: 87, pibCresc: 3, divida: 220, desemprego: 60, homicidios: 5, estabilidade: -2.4, leis: -1.5, governo: -1.7, voz: -1.6, vida: 66, desnutricao: 20 },
  CUB: { populacao: 11e6, homicidios: 4.4, estabilidade: .1, leis: -.5, governo: -.5, voz: -1.5, vida: 78, desnutricao: 2.5, inflacao: undefined, pibCresc: -12, divida: undefined },
  JPN: { populacao: 123e6, inflacao: 2.5, pibCresc: .8, divida: 230, desemprego: 2.5, homicidios: .2, estabilidade: 1, leis: 1.5, governo: 1.6, voz: 1, vida: 84, desnutricao: 3 },
  USA: { populacao: 342e6, inflacao: 3, pibCresc: 2, divida: 125, desemprego: 4.3, homicidios: 5.8, estabilidade: 0, leis: 1.4, governo: 1.2, voz: .8, vida: 79, desnutricao: 2.5 },
  MEX: { populacao: 131e6, inflacao: 4, pibCresc: 1, divida: 60, desemprego: 3, homicidios: 24, estabilidade: -.7, leis: -.8, governo: -.3, voz: 0, vida: 75, desnutricao: 3 },
  ARG: { populacao: 46e6, inflacao: 30, pibCresc: 3, divida: 70, desemprego: 7.5, homicidios: 4, estabilidade: -.1, leis: -.4, governo: -.2, voz: .5, vida: 77, desnutricao: 3 },
};
const FAIXA = { usd: 1e10, pct: 12, num: 2e7, anos: 40, dec: 8, ind: 3 };
const inv = (m, c) => m.id in (REAIS[c] || {}) ? REAIS[c][m.id] : m.un === 'ind' ? hash(c) * 3.4 - 1.7 : m.id === 'vida' ? 58 + hash(c) * 26 : hash(m.id + c) * FAIXA[m.un];
const JSONr = v => new Response(JSON.stringify(v)), TXT = v => new Response(v);
function zip(txt) {
  const d = zlib.deflateRawSync(txt), nome = Buffer.from('x.CSV'), l = Buffer.alloc(30), c = Buffer.alloc(46), f = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt16LE(5, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(5, 28);
  f.writeUInt32LE(0x06054b50); f.writeUInt32LE(35 + d.length, 16);
  return new Response(Buffer.concat([l, nome, d, c, nome, f]));
}
const iso = d => new Date(d).toISOString();
const CAB = 'id,relid,year,active_year,code_status,type_of_violence,conflict_dset_id,conflict_new_id,conflict_name,dyad_dset_id,dyad_new_id,dyad_name,side_a_dset_id,side_a_new_id,side_a,side_b_dset_id,side_b_new_id,side_b,number_of_sources,source_article,source_office,source_date,source_headline,source_original,where_prec,where_coordinates,where_description,adm_1,adm_2,latitude,longitude,geom_wkt,priogrid_gid,country,country_id,region,event_clarity,date_prec,date_start,date_end,deaths_a,deaths_b,deaths_civilians,deaths_unknown,best,high,low,gwnoa,gwnob'.split(',');
function ged() {
  const l = [CAB.join(',')]; let id = 1;
  const ev = (country, tipo, best, par, adm = '') => { for (let i = 0; i < 12; i++) { const o = { id: id++, type_of_violence: tipo, dyad_name: par, country, adm_1: adm, best: Math.round(best / 12 * (.5 + hash(country + i))), date_start: iso(Date.now() - i * 28 * 864e5).slice(0, 10) + ' 00:00:00.000', source_article: '"Diz ""fonte"",\ncom quebra"' }; l.push(CAB.map(c => o[c] ?? '').join(',')); } };
  ev('Ukraine', 1, 70000, 'Government of Russia - Government of Ukraine'); ev('Sudan', 1, 12000, 'Government of Sudan - RSF'); ev('Mexico', 2, 9000, 'CJNG - Sinaloa'); ev('Brazil', 2, 1500, 'CV - PCC');
  ev('Israel', 1, 9000, 'Government of Israel - Hamas', 'Gaza strip'); ev('Myanmar (Burma)', 1, 9000, 'Government of Myanmar - AA'); ev('DR Congo (Zaire)', 3, 5000, 'M23 - Civilians'); ev('Yemen (North Yemen)', 1, 900, 'Government of Yemen - Ansarallah');
  return l.join('\r\n');
}
const quente = { CUB: .6, UKR: .6, SDN: .6, PSE: .7, IRN: .5, MMR: .45, VEN: .4 };
const gdelt = () => paises.filter(p => p.fips[0]).flatMap(p => Array.from({ length: 1 + Math.round(hash(p.iso3) * 6) }, (_, i) => {
  const c = Array(61).fill(''); c[28] = hash(p.iso3 + i + Math.random()) < (quente[p.iso3] || .1 + hash(p.en) * .12) ? ['13', '19', '15'][i % 3] : '04'; c[34] = '-2.5'; c[53] = p.fips[0]; return c.join('\t');
})).join('\n');

globalThis.fetch = async url => {
  const u = String(url);
  let m;
  if ((m = u.match(/worldbank.*indicator\/([^?]+)/))) {
    if (m[1] === 'SH.MED.PHYS.ZS') return JSONr([{ message: [{ id: '175', value: 'The indicator was not found.' }] }]);
    const k = metricas.find(x => x.wb === m[1]);
    return JSONr([{ page: 1, total: 216 }, [{ countryiso3code: 'WLD', country: { id: '1W' }, date: '2025', value: 1 }, ...paises.filter(p => p.soberano && p.iso3 !== 'TWN').map(p => ({ indicator: { id: m[1] }, country: { id: p.iso2 }, countryiso3code: p.iso3 === 'UNK' ? 'XKX' : p.iso3, date: '2025', value: inv(k, p.iso3) ?? null }))]]);
  }
  if ((m = u.match(/datamapper\/api\/v1\/(\w+)/))) {
    const k = metricas.find(x => x.fmi === m[1]), v = {};
    for (const p of paises) if (p.onu && !['CUB', 'PRK'].includes(p.iso3)) { v[p.iso3] = {}; for (let a = 1995; a <= 2031; a++) v[p.iso3][a] = inv(k, p.iso3) / (k.fator || 1) * (1 + (a - new Date().getFullYear()) * .03); }
    return JSONr({ values: { [m[1]]: v } });
  }
  if (u.endsWith('ucdp.uu.se/downloads/')) return TXT('<a href="candidateged/GEDEvent_v20_0_1.csv">x</a><a href="candidateged/GEDEvent_v' + String(new Date().getUTCFullYear()).slice(2) + '_0_11.csv">y</a>');
  if (u.includes('GEDEvent')) return TXT(ged());
  if (u.includes('travel.state.gov')) return TXT('<rss><channel>' + paises.filter(p => p.onu && p.iso3 !== 'USA').map(p => { const l = { UKR: 4, SDN: 4, CUB: 3, BRA: 2, MEX: 2, CHE: 1, JPN: 1, ARG: 1 }[p.iso3] || 1 + Math.floor(hash(p.iso3) * 2.4); return `<item><title>${p.en.replace('&', '&amp;')} - Level ${l}: X</title><link>https://travel.state.gov/x/destination.${p.iso3.toLowerCase()}.html</link><pubDate>Mon, 28 Dec 2026</pubDate><description><![CDATA[<p>x</p>]]></description></item>`; }).join('') + '</channel></rss>');
  if (u.includes('gdacs')) return JSONr({ features: [{ properties: { eventtype: 'EQ', alertlevel: 'Orange', iso3: 'CHN', affectedcountries: [], fromdate: '2026-12-26T08:58:07', todate: '2026-12-26T08:58:07', url: { report: 'https://www.gdacs.org/x' }, severitydata: { severitytext: 'Magnitude 5.1M' } } }, { properties: { eventtype: 'DR', alertlevel: 'Orange', iso3: 'ABW', affectedcountries: [{ iso3: 'BRA' }, { iso3: 'COL' }], fromdate: '2026-04-21T00:00:00', url: { report: 'https://www.gdacs.org/y' } } }] });
  if (u.includes('oni.ascii')) return TXT('SEAS  YR   TOTAL   ANOM\n  ASO 2026  29.28   2.51\n  SON 2026  29.44   2.73\n');
  if (u.includes('gistemp')) return TXT('Land-Ocean: Global Means\nYear,Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec,J-D,D-N,DJF,MAM,JJA,SON\n2025,1.2,1.2,1.2,1.2,1.1,1.1,1.0,1.1,1.2,1.2,1.2,1.1,1.15,1.1,1.2,1.2,1.1,1.2\n2026,1.2,1.2,1.2,1.3,1.3,1.3,1.3,1.3,1.4,1.4,1.4,***,***,***,1.2,1.2,1.3,1.4\n');
  if (u.includes('open-meteo')) {
    const q = new URL(u).searchParams, lat = q.get('latitude').split(','), lon = q.get('longitude').split(',');
    return JSONr(lat.map((a, i) => { const h = hash(a + lon[i]);
      if (u.includes('air-quality')) { const t0 = new Date(new Date().toISOString().slice(0, 10)).getTime() - 864e5; return { hourly: { time: Array.from({ length: 48 }, (_, k) => iso(t0 + k * 36e5).slice(0, 16)), pm2_5: Array.from({ length: 48 }, (_, k) => k > 46 ? null : 4 + h ** 3 * 90) } }; }
      return { daily: { apparent_temperature_max: [35 - Math.abs(a) * .5 + h * 10, null, 30], temperature_2m_min: [22 - Math.abs(a) * .7, 5, 5], precipitation_sum: [h ** 6 * 160, 0, 0], wind_gusts_10m_max: [20 + h * 50, 30, 30] } }; }));
  }
  if (u.includes('er-api')) return JSONr({ rates: { USD: 1, BRL: 5.6, EUR: .93, ARS: 1630, CUP: 24 }, time_last_update_unix: 1 });
  if (u.endsWith('lastupdate.txt')) { const t = new Date(Math.floor(Date.now() / 9e5) * 9e5).toISOString().replace(/\D/g, '').slice(0, 14); return TXT(`1 a http://data.gdeltproject.org/gdeltv2/${t}.export.CSV.zip\n`); }
  if (u.includes('.export.CSV.zip')) return zip(gdelt());
  if (u.includes('agenciabrasil')) return TXT('<rss><channel>' + ['Exemplo: Rússia condena ataque dos EUA a Cuba', 'Exemplo: EUA bombardeiam Cuba', 'Exemplo: aéreas suspendem voos após ataque militar em Havana', 'Exemplo: Cuba vive crise com bloqueio de petróleo', 'Exemplo: Cuba sofre novo apagão', 'Exemplo: ameaça dos EUA a Cuba preocupa a ONU', 'Exemplo: Cuba anuncia festival de música', 'Exemplo: ataque com drones atinge Kiev', 'Exemplo: Sudão do Sul adia eleição', 'Exemplo <b>x</b> &amp; Suíça vota nova lei'].map((t, i) => `<item><title><![CDATA[${t}]]></title><link>https://exemplo.com/${i}</link><pubDate>${new Date(Date.now() - i * 5e6).toUTCString()}</pubDate><description>resumo</description></item>`).join('') + '</channel></rss>');
  if (u.includes('gazetadopovo')) return TXT(`<rss><channel><item><title>Exemplo: Canadá nega ter participado do ataque a Cuba</title><link>https://exemplo.com/g1</link><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`);
  if (u.includes('api/v2/doc')) return JSONr({ articles: [{ url: 'https://exemplo.com/a', title: 'Example: talks resume', domain: 'exemplo.com', seendate: iso(Date.now()).replace(/[-:]|\.\d+/g, '') }] });
  if (u.includes('/chat/completions')) return JSONr({ choices: [{ message: { content: 'Resumo de teste.\n\nSegundo parágrafo.' } }] });
  return new Response('', { status: 503 });
};
