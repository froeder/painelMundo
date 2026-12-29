'use strict';
const zlib = require('node:zlib');

const espera = ms => new Promise(r => setTimeout(r, ms));
const limita = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
// Converte v da faixa [de0, de100] para 0..100 (aceita faixa invertida).
const faixa = (v, de0, de100) => limita((v - de0) / (de100 - de0) * 100);

async function baixar(url, { tipo = 'json', timeout = 60000, tentativas = 2, ...op } = {}) {
  let erro;
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(url, {
        ...op, signal: AbortSignal.timeout(timeout),
        headers: { 'user-agent': 'painelMundo/1.0 (painel pessoal)', accept: '*/*', ...op.headers },
      });
      if (!r.ok) { await r.body?.cancel(); throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); }
      if (tipo === 'buffer') return Buffer.from(await r.arrayBuffer());
      return tipo === 'texto' ? await r.text() : await r.json();
    } catch (e) {
      erro = e;
      if (e.status >= 400 && e.status < 500 && e.status !== 429) break;
      if (i + 1 < tentativas) await espera(2000 * (i + 1));
    }
  }
  throw erro;
}

// CSV com aspas e quebras de linha dentro de campos. Gera um vetor por linha.
function* linhasCSV(t) {
  let linha = [], i = 0;
  if (t.charCodeAt(0) === 0xfeff) i = 1;
  while (i < t.length) {
    let campo;
    if (t[i] === '"') {
      campo = ''; i++;
      for (;;) {
        const f = t.indexOf('"', i);
        if (f < 0) { campo += t.slice(i); i = t.length; break; }
        campo += t.slice(i, f); i = f + 1;
        if (t[i] === '"') { campo += '"'; i++; } else break;
      }
    } else {
      const ini = i;
      while (i < t.length && t[i] !== ',' && t[i] !== '\n' && t[i] !== '\r') i++;
      campo = t.slice(ini, i);
    }
    linha.push(campo);
    while (i < t.length && t[i] !== ',' && t[i] !== '\n') i++;
    if (t[i] === ',') { i++; if (i >= t.length) linha.push(''); continue; }
    i++;
    if (linha.length > 1 || linha[0] !== '') yield linha;
    linha = [];
  }
  if (linha.length) yield linha;
}
function* lerCSV(t) {
  let cab;
  for (const l of linhasCSV(t)) {
    if (!cab) { cab = l; continue; }
    const o = {};
    for (let i = 0; i < cab.length; i++) o[cab[i]] = l[i];
    yield o;
  }
}

// Extrai o primeiro arquivo de um .zip, sem dependências.
function abrirZip(b) {
  let f = b.length - 22;
  while (f >= 0 && b.readUInt32LE(f) !== 0x06054b50) f--;
  if (f < 0) throw new Error('zip inválido');
  const c = b.readUInt32LE(f + 16);
  if (b.readUInt32LE(c) !== 0x02014b50) throw new Error('zip inválido');
  const metodo = b.readUInt16LE(c + 10), tam = b.readUInt32LE(c + 20), loc = b.readUInt32LE(c + 42);
  const ini = loc + 30 + b.readUInt16LE(loc + 26) + b.readUInt16LE(loc + 28);
  const d = b.subarray(ini, ini + tam);
  return metodo === 0 ? d : zlib.inflateRawSync(d, { maxOutputLength: 64 * 1024 * 1024 });
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodifica = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const limpaTexto = s => decodifica(decodifica(s.replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
function lerRSS(xml) {
  const itens = [];
  for (const [, , corpo] of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const tag = n => { const m = corpo.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`)); return m ? limpaTexto(m[1]) : ''; };
    const link = tag('link') || decodifica(corpo.match(/<link\b[^>]*href="([^"]+)"/)?.[1] || '');
    const data = Date.parse(tag('pubDate') || tag('dc:date') || tag('published') || tag('updated'));
    if (tag('title') && /^https?:\/\//.test(link)) itens.push({ titulo: tag('title'), resumo: tag('description').slice(0, 280), link, data: Number.isFinite(data) ? data : null });
  }
  return itens;
}

module.exports = { espera, limita, faixa, baixar, linhasCSV, lerCSV, abrirZip, lerRSS };
