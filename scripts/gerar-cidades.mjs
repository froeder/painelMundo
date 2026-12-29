// Gera data/cidades.json: capital e maiores cidades de cada país, para medir clima e ar.
// uso: node scripts/gerar-cidades.mjs ne_50m_populated_places_simple.geojson
//   -> github.com/nvkelso/natural-earth-vector (domínio público)
import fs from 'node:fs';
const PT = { Philadelphia: 'Filadélfia', 'New Orleans': 'Nova Orleans', Beijing: 'Pequim', 'New York': 'Nova York', London: 'Londres', Moscow: 'Moscou', Tokyo: 'Tóquio', Cairo: 'Cairo', Delhi: 'Délhi', 'New Delhi': 'Nova Délhi', Bombay: 'Mumbai', Mumbai: 'Mumbai', 'Mexico City': 'Cidade do México', Seoul: 'Seul', Shanghai: 'Xangai', Guangzhou: 'Cantão', Kiev: 'Kiev', Kyiv: 'Kiev', Baghdad: 'Bagdá', Tehran: 'Teerã', Damascus: 'Damasco', Beirut: 'Beirute', Kabul: 'Cabul', Riyadh: 'Riad', 'Washington,  D.C.': 'Washington', 'Washington, D.C.': 'Washington', Brasilia: 'Brasília', Bogota: 'Bogotá', Rome: 'Roma', Milan: 'Milão', Athens: 'Atenas', Vienna: 'Viena', Warsaw: 'Varsóvia', Lisbon: 'Lisboa', Brussels: 'Bruxelas', Copenhagen: 'Copenhague', Stockholm: 'Estocolmo', Helsinki: 'Helsinque', Prague: 'Praga', Budapest: 'Budapeste', Bucharest: 'Bucareste', Belgrade: 'Belgrado', Berlin: 'Berlim', Munich: 'Munique', Geneva: 'Genebra', Jerusalem: 'Jerusalém', Singapore: 'Singapura', Khartoum: 'Cartum', Algiers: 'Argel', Tunis: 'Túnis', Nairobi: 'Nairóbi', 'Cape Town': 'Cidade do Cabo', Johannesburg: 'Joanesburgo', 'Los Angeles': 'Los Angeles', Havana: 'Havana', Santiago: 'Santiago', Marseille: 'Marselha', Barcelona: 'Barcelona', Hanoi: 'Hanói', Karachi: 'Karachi', Dhaka: 'Daca', Kolkata: 'Calcutá', Jakarta: 'Jacarta', Manila: 'Manila', Sydney: 'Sydney', 'St. Petersburg': 'São Petersburgo' };
const soberanos = JSON.parse(fs.readFileSync(new URL('../data/paises.json', import.meta.url))).filter(p => p.soberano);
const todas = JSON.parse(fs.readFileSync(process.argv[2])).features.map(f => f.properties);
const extra = { PSE: [['Gaza', 31.5, 34.47, 6e5], ['Ramallah', 31.9, 35.2, 153000]], UNK: [['Pristina', 42.66, 21.17, 2e5]], NRU: [['Yaren', -0.55, 166.92, 11000]] };
const saida = [];
for (const p of soberanos) {
  const max = p.area > 4e6 ? 7 : p.area > 1e6 ? 4 : p.area > 2e5 ? 2 : 1;
  const l = todas.filter(c => c.adm0_a3 === p.iso3).sort((a, b) => b.adm0cap - a.adm0cap || b.pop_max - a.pop_max).slice(0, max).map(c => [PT[c.name.replace(/\s+/g, ' ')] || c.name.replace(/\s+/g, ' '), +c.latitude.toFixed(2), +c.longitude.toFixed(2), c.pop_max]);
  for (const c of l.length ? l : extra[p.iso3] || []) saida.push([p.iso3, ...c]);
}
fs.writeFileSync(new URL('../data/cidades.json', import.meta.url), '[\n' + saida.map(c => JSON.stringify(c)).join(',\n') + '\n]\n');
console.log(saida.length, 'cidades em', new Set(saida.map(c => c[0])).size, 'países');
