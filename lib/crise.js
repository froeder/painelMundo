'use strict';
// Descobre, pelas manchetes, qual país está SOFRENDO uma ação militar ou um golpe agora.
// "Rússia condena ataque dos EUA a Cuba" aponta só para Cuba.
const PESSOAS = new Set(['Trump', 'Casa Branca', 'Putin', 'Zelensky', 'Kremlin', 'Netanyahu', 'Macron', 'Milei']);
const LIGA = '(?:(?:o|a|os|as|sul d[aeo]|norte d[aeo]|leste d[aeo]|oeste d[aeo]|capital d[aeo]|territ[óo]rio d[aeo]) )?';
const CONTRA = new RegExp(`(?:^|\\s)(?:contra|a|à|ao|às|aos) ${LIGA}$`, 'i');
const EM = new RegExp(`(?:^|\\s)(?:em|no|na|nos|nas|sobre) ${LIGA}$`, 'i');
const ACAO = /(?<!\p{L})(ataques?|bombardeios?|ofensivas?|invas[ãa]o|agress[ãa]o|incurs[ãa]o|interven[çc][ãa]o(?: militar)?|opera[çc][ãa]o militar|a[çc][ãa]o militar)(?!\p{L})(?=[^;:.!?]{0,60}$)/giu;
const FORTE = /bombardeio|invas|incurs|militar/i;
const QUALIFICA = /a[ée]re|militar|m[íi]ss|drone|bomb|american|israelense|russ[oa]|ucranian|iranian|(?:^|\s)d[aeo]s? \p{Lu}/u;
const VERBO = /(?<!\p{L})(atac(?:a|am|ou|aram|ar)|bombarde(?:ia|iam|ou|aram|ar)|invad(?:e|em|iu|iram|ir))\s+(?:[^\s,;:.!?]+\s+){0,3}$/iu;
const ATINGE = /(?<!\p{L})(m[íi]sse(?:il|is)|drones?|bombas?|ca[çc]as|for[çc]as armadas)\s[^,;:.!?]{0,25}(?<!\p{L})(atingem?|atingiu|atingiram|contra)\s+(?:[^\s,;:.!?]+\s+){0,2}$/iu;
const GOLPE = /golpe (?:de estado|militar)[^;:.!?]{0,20}\s(?:em|no|na|nas|nos) $/i;
const SOFRE = /^\s(?:(?:é|foi|volta a ser) (?:atacad|bombardead|invadid)[ao]|(?:sofre|denuncia|repudia|condena) (?:\S+ )?["“']?(?:agress[ãa]o|bombardeio|invas[ãa]o))/i;
// Hipótese, ameaça ou exercício logo antes da ação não é ação.
const HIPOTESE = /(amea[çc]\p{L}*|pode|podem|poderia\p{L}*|descart\p{L}*|planej\p{L}*|cogit\p{L}*|risco de|teme\p{L}*|temor de|poss[íi]vel|poss[íi]veis|eventual|iminente|evitar|impedir|simula\p{L}*|hip[óo]tese de|sinal de|sinais de|n[ãa]o|quer|querem|estuda\p{L}*|sem)\s+(?:[^\s,;:.!?]+\s+){0,2}$/iu;
const OUTRO = /cibern|(?:ofensiva|ataque|agress[ãa]o|interven[çc][ãa]o) (?:diplom|comerci|econ[ôo]m|tur[íi]st|judici|do banco|do fmi)|complet\S+ \S+ (?:anos?|m[êe]s|meses)|perto d|pr[óo]xim[ao] d|hacker|tubar|card[íi]ac|xen[óo]fob|a tiros|\bfaca|\banos (?:d[aeo]|ap[óo]s)|relembr|anivers[áa]rio|julgamento|condenad|r[ée]us?\b|trama golpista|tentativa de golpe|tarifa|copa|gols?\b/i;

function alvos(titulo, reNomes, mapaNomes) {
  if (OUTRO.test(titulo)) return [];
  const r = new Set();
  for (const m of titulo.matchAll(reNomes)) {
    if (PESSOAS.has(m[1])) continue;
    const antes = titulo.slice(0, m.index), depois = titulo.slice(m.index + m[1].length), pais = mapaNomes.get(m[1]);
    const certo = i => !HIPOTESE.test(antes.slice(0, i));
    const ac = [...antes.matchAll(ACAO)].pop(); let ok = false;
    if (ac && certo(ac.index)) {
      const meio = antes.slice(ac.index + ac[1].length);
      if (CONTRA.test(meio)) ok = true;
      else if (EM.test(meio) && (FORTE.test(ac[1]) || QUALIFICA.test(meio))) ok = true;
    }
    for (const re of [VERBO, ATINGE]) { const v = antes.match(re); if (v && certo(v.index)) ok = true; }
    if (GOLPE.test(antes) && certo(antes.search(/golpe (?:de|militar)/i)) || SOFRE.test(depois)) ok = true;
    if (ok) r.add(pais);
  }
  return [...r];
}

// Junta manchetes e GDELT. nivel 2 = noticiada por várias fontes; 1 = um sinal só.
function avaliar(manchetes, g, agora = Date.now()) {
  const l = manchetes.filter(i => i.data > agora - 5 * 864e5), veiculos = new Set(l.map(i => i.fonte)).size;
  // Combates e ataques aéreos em que o autor é de outro país.
  const externo = !!g && g.x >= 30 && g.x / g.n >= 0.05;
  const nivel = l.length >= 3 && (veiculos >= 2 || externo || l.length >= 6) ? 2 : l.length >= 2 || externo ? 1 : 0;
  if (!nivel) return null;
  return { nivel, total: l.length, veiculos, externo, manchetes: l.slice(0, 4).map(({ titulo, link, fonte, data }) => ({ titulo, link, fonte, data })) };
}
module.exports = { alvos, avaliar };
