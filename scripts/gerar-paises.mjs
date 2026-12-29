// Gera data/paises.json. Só precisa rodar de novo se o cadastro de países mudar.
// uso: node scripts/gerar-paises.mjs countries.json country-codes.csv
//   countries.json     -> github.com/mledoze/countries
//   country-codes.csv  -> github.com/datasets/country-codes
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { lerCSV } = createRequire(import.meta.url)('../lib/util.js');
const [, , arqPaises, arqCodigos] = process.argv;
const nome = new Intl.DisplayNames('pt-BR', { type: 'region' });
const lingua = new Intl.DisplayNames('pt-BR', { type: 'language', fallback: 'none' });
const moeda = new Intl.DisplayNames('pt-BR', { type: 'currency', fallback: 'none' });
const continente = { 'North America': 'América do Norte', 'South America': 'América do Sul', 'Central America': 'América Central', Caribbean: 'Caribe' };
const regiao = { Africa: 'África', Europe: 'Europa', Asia: 'Ásia', Oceania: 'Oceania', Antarctic: 'Antártida', Americas: 'Américas' };
const curtos = { USA: 'Estados Unidos', GBR: 'Reino Unido', PSE: 'Palestina', COD: 'RD Congo', COG: 'Congo', MMR: 'Mianmar', UNK: 'Kosovo', HKG: 'Hong Kong', MAC: 'Macau', CIV: 'Costa do Marfim' };
const fips = {};
for (const l of lerCSV(fs.readFileSync(arqCodigos, 'utf8'))) fips[l['ISO3166-1-Alpha-3']] = (l.FIPS || '').split(',').map(s => s.trim()).filter(s => /^[A-Z]{2}$/.test(s));
fips.SRB = ['RI', 'RB']; fips.UNK = ['KV'];
const saida = JSON.parse(fs.readFileSync(arqPaises, 'utf8')).filter(c => c.cca3 !== 'ATA').map(c => ({
  iso3: c.cca3, iso2: c.cca2, num: c.ccn3 || null,
  nome: curtos[c.cca3] || nome.of(c.cca2), en: c.name.common, oficialEn: c.name.official,
  nomesEn: [...new Set([c.name.common, c.name.official, ...c.altSpellings.filter(a => a.length > 3)])],
  capital: c.capital || [], regiao: continente[c.subregion] || regiao[c.region] || c.region,
  linguas: Object.entries(c.languages || {}).map(([k, v]) => lingua.of(k) || v),
  moedas: Object.entries(c.currencies || {}).map(([k, v]) => ({ cod: k, nome: moeda.of(k) || v.name, simb: v.symbol })),
  area: c.area, fronteiras: c.borders || [], latlng: c.latlng, soberano: !!c.independent || ['PSE', 'UNK', 'TWN'].includes(c.cca3), onu: !!c.unMember, fips: fips[c.cca3] || [],
}));
fs.writeFileSync(new URL('../data/paises.json', import.meta.url), '[\n' + saida.map(p => JSON.stringify(p)).join(',\n') + '\n]\n');
console.log(saida.length, 'países e territórios');
