'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CORES = { estavel: '#3d9b6a', atencao: '#e6c34d', elevado: '#ea8a3c', critico: '#d8453e' };
const SEM = '#3a5057';
const ESCALA = ['#1f4e5a', '#2f7480', '#4c9ba0', '#86c3ba', '#d6ecd9'];
const CAMADAS = [
  { id: 'risco', nome: 'Risco' },
  { id: 'pibPc', nome: 'PIB per capita', un: 'usd' }, { id: 'pibCresc', nome: 'Crescimento do PIB', un: 'pct' },
  { id: 'inflacao', nome: 'Inflação', un: 'pct' }, { id: 'divida', nome: 'Dívida pública', un: 'pct' },
  { id: 'desemprego', nome: 'Desemprego', un: 'pct' }, { id: 'populacao', nome: 'População', un: 'num' },
  { id: 'vida', nome: 'Expectativa de vida', un: 'anos' }, { id: 'homicidios', nome: 'Homicídios', un: 'dec' },
  { id: 'estabilidade', nome: 'Estabilidade política', un: 'ind' }, { id: 'corrupcao', nome: 'Controle da corrupção', un: 'ind' },
];
const DESTAQUES = ['pib', 'pibPc', 'populacao', 'divida', 'inflacao', 'vida'];

const n = (v, d = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
function grande(v) {
  const a = Math.abs(v);
  for (const [t, um, s] of [[1e12, 'trilhão', 'trilhões'], [1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões']])
    if (a >= t) { const x = v / t; return n(x, Math.abs(x) < 10 ? 2 : 1) + ' ' + (Math.abs(x) < 2 ? um : s); }
  return n(v, a < 100 ? 1 : 0);
}
const valor = (v, un) => v == null ? 'sem dado' : un === 'usd' ? 'US$ ' + grande(v) : un === 'pct' ? n(v) + '%' : un === 'anos' ? n(v) + ' anos' : un === 'num' ? grande(v) : n(v, 2);
const dia = t => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
const diaISO = s => s ? s.split('-').reverse().join('/') : '';
const quando = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 2 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : m < 2880 ? 'ontem' : dia(t); };
const bandeira = c => /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt())) : '';
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pegar = async (u, o) => { const r = await fetch(u, o); const j = await r.json(); if (!r.ok) throw new Error(j.erro || 'erro ' + r.status); return j; };

let mundo, porIso, camada = 'risco', filtro = null, sel = null, sel2 = null, escolhendo = false, escala = null, vez = 0;
const svg = d3.select('#mapa'), g = svg.append('g');
let proj, caminho, terras = [], L = 0, A = 0;
const zoom = d3.zoom().scaleExtent([1, 24]).on('zoom', e => {
  g.attr('transform', e.transform);
  g.selectAll('circle').attr('r', 4.4 / e.transform.k);
});

// ---------- Mapa ----------
const doMapa = f => ({ Kosovo: 'UNK', 'N. Cyprus': 'CYP', Somaliland: 'SOM' })[f.properties.name] || mundo.porNum.get(f.id);
function desenhar() {
  const r = $('.mapa').getBoundingClientRect(); if (!r.width || (r.width === L && r.height === A)) return;
  L = r.width; A = r.height;
  const estreito = L < 700;
  proj = d3.geoNaturalEarth1().fitExtent([[4, 8], [L - 26, A - (estreito ? 44 : 60)]], { type: 'MultiPoint', coordinates: [[-150, 62], [-125, 40], [-70, -55], [-40, 82], [100, 78], [178, 66], [178, -42]] });
  caminho = d3.geoPath(proj);
  zoom.extent([[0, 0], [L, A]]).translateExtent([[-L * .1, -A * .2], [L * 1.1, A * 1.2]]);
  g.selectAll('path').data(terras).join(en => en.append('path').call(ligar)).attr('d', t => caminho(t.f));
  // Países pequenos demais para acertar com o dedo ganham um ponto.
  const mini = mundo.paises.filter(p => p.soberano && p.area < 3000);
  g.selectAll('circle').data(mini).join(en => en.append('circle').attr('r', 4).call(ligar))
    .attr('cx', p => proj([p.latlng[1], p.latlng[0]])[0]).attr('cy', p => proj([p.latlng[1], p.latlng[0]])[1]);
  svg.call(zoom).on('dblclick.zoom', null);
  pintar();
}
function ligar(s) {
  s.attr('data-iso', t => t.iso3).attr('tabindex', t => t.iso3 && t.principal !== false ? 0 : null).attr('role', 'button').attr('aria-label', t => porIso.get(t.iso3)?.nome)
    .on('click', (e, t) => t.iso3 && abrir(t.iso3))
    .on('keydown', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(t.iso3); } })
    .on('pointerenter pointermove', (e, t) => { if (e.pointerType === 'mouse') dica(e, t); })
    .on('pointerleave', (e, t) => { $('#dica').hidden = true; realce(t.iso3, false); });
}
const realce = (iso, v) => g.selectAll(`[data-iso="${iso}"]`).classed('hover', v);
function dica(e, t) {
  const p = porIso.get(t.iso3), d = $('#dica'); if (!p) return;
  realce(t.iso3, true);
  const c = CAMADAS.find(c => c.id === camada);
  d.innerHTML = `<b>${esc(p.nome)}</b>` + (camada === 'risco' ? (p.nota == null ? 'sem dados suficientes' : `${nomeNivel(p.nivel)} (${p.nota})${p.porque[0] ? ': ' + esc(p.porque[0]) : ''}`) : `${c.nome}: ${valor(p.m[camada], c.un)}`);
  d.hidden = false;
  const r = $('.mapa').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  d.style.left = Math.max(8, Math.min(x + 14, r.width - d.offsetWidth - 8)) + 'px';
  d.style.top = (y + d.offsetHeight + 24 > r.height ? y - d.offsetHeight - 12 : y + 18) + 'px';
}
const nomeNivel = id => mundo.niveis.find(x => x.id === id)?.nome || 'Sem dados';
const cor = p => !p ? SEM : camada === 'risco' ? CORES[p.nivel] || SEM : p.m[camada] == null ? SEM : escala(p.m[camada]);
const faixaDe = p => camada === 'risco' ? p.nivel || 'nada' : p.m[camada] == null ? 'nada' : String(ESCALA.indexOf(escala(p.m[camada])));
function pintar() {
  if (camada !== 'risco') escala = d3.scaleQuantile(mundo.paises.map(p => p.m[camada]).filter(v => v != null), ESCALA);
  g.selectAll('path,circle').attr('fill', t => cor(porIso.get(t.iso3)))
    .classed('apagado', t => { const p = porIso.get(t.iso3); return filtro != null && (!p || faixaDe(p) !== filtro); })
    .classed('sel', t => !!sel && t.iso3 === sel).classed('sel2', t => !!sel2 && t.iso3 === sel2);
  for (const i of [sel2, sel]) if (i) g.selectAll(`path[data-iso="${i}"]`).raise();
  if (sel) g.selectAll('circle').raise();
  legenda();
}
function legenda() {
  const conta = {}; for (const p of mundo.paises) if (p.soberano) conta[faixaDe(p)] = (conta[faixaDe(p)] || 0) + 1;
  const b = (id, c, nome) => `<button type="button" data-f="${id}" aria-pressed="${filtro === id}"><i style="background:${c}"></i>${nome} <b>${conta[id] || 0}</b></button>`;
  let h;
  if (camada === 'risco') h = mundo.niveis.map(x => b(x.id, CORES[x.id], x.nome)).join('');
  else if (!mundo.paises.some(p => p.m[camada] != null)) h = '';
  else { const c = CAMADAS.find(c => c.id === camada), q = escala.quantiles(); h = ESCALA.map((k, i) => b(String(i), k, i === 0 ? 'até ' + valor(q[0], c.un) : i === 4 ? 'mais de ' + valor(q[3], c.un) : 'até ' + valor(q[i], c.un))).join(''); }
  $('#legenda').innerHTML = h + (conta.nada ? b('nada', SEM, 'Sem dados') : '');
}
$('#legenda').onclick = e => { const b = e.target.closest('button'); if (!b) return; filtro = filtro === b.dataset.f ? null : b.dataset.f; pintar(); if (!sel) inicio(); };
function caixa(iso) {
  const alvo = terras.filter(t => t.iso3 === iso && t.principal !== false).sort((a, b) => caminho.area(b.f) - caminho.area(a.f))[0], p = porIso.get(iso);
  if (!alvo) { const [x, y] = proj([p.latlng[1], p.latlng[0]]); return [[x, y], [x, y]]; }
  // Usa a maior parte do território: evita que a Guiana ou o Alasca puxem o enquadramento.
  const geo = alvo.f.geometry, partes = geo.type === 'MultiPolygon' ? geo.coordinates.map(c => ({ type: 'Polygon', coordinates: c })) : [geo];
  return caminho.bounds(partes.sort((a, b) => caminho.area(b) - caminho.area(a))[0]);
}
function focar(...isos) {
  const cs = isos.map(caixa), lado = (f, i, j) => f(...cs.map(c => c[i][j]));
  const x0 = lado(Math.min, 0, 0), y0 = lado(Math.min, 0, 1), x1 = lado(Math.max, 1, 0), y1 = lado(Math.max, 1, 1);
  const k = Math.max(1, Math.min(14, (isos.length > 1 ? .68 : .45) / Math.max((x1 - x0) / L, (y1 - y0) / A, .001)));
  svg.transition().duration(matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 650).call(zoom.transform, d3.zoomIdentity.translate(L / 2, A / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
}

// ---------- Painel inicial ----------
const selo = p => `<span class="selo ${p.nivel || 'semdado'}">${p.nota ?? '–'}</span>`;
const varia = v => !v ? '' : `<span class="var ${v > 0 ? 'sobe' : 'desce'}">${v > 0 ? '▲' : '▼'} ${Math.abs(v)}</span>`;
function inicio() {
  const c = CAMADAS.find(c => c.id === camada), P = $('#painel');
  let l = mundo.paises.filter(p => p.soberano && (filtro == null || faixaDe(p) === filtro)), titulo, linha;
  if (camada === 'risco') {
    l = l.filter(p => p.nota != null || filtro === 'nada').sort((a, b) => b.nota - a.nota || a.nome.localeCompare(b.nome));
    if (filtro === 'estavel') l.reverse();
    titulo = filtro ? nomeNivel(filtro === 'nada' ? null : filtro) : l.length ? `${l.filter(p => p.nivel === 'critico').length} países em risco crítico agora` : 'Buscando os primeiros dados';
    linha = p => `${selo(p)}<span><b>${esc(p.nome)}</b><small>${esc(p.porque[0] || p.regiao)}</small></span>${varia(p.var7)}`;
  } else {
    l = l.filter(p => p.m[camada] != null || filtro === 'nada').sort((a, b) => b.m[camada] - a.m[camada]);
    titulo = c.nome;
    linha = (p, i) => `<span class="fraca">${i + 1}º</span><span><b>${esc(p.nome)}</b></span><b>${valor(p.m[camada], c.un)}</b>`;
  }
  const total = l.length; if (filtro == null && camada === 'risco') l = l.slice(0, 40);
  P.innerHTML = `<h2>${esc(titulo)}</h2>
    <p class="fraca">${camada === 'risco' ? (total ? 'Nota de 0 a 100: quanto maior, mais risco. Toque em um país para ver tudo sobre ele.' : 'A primeira coleta leva alguns minutos. Esta página se atualiza sozinha.') : 'Do maior para o menor.'}</p>
    <ul class="lista rank">${l.map((p, i) => `<li><button type="button" data-iso="${p.iso3}">${linha(p, i)}</button></li>`).join('')}</ul>
    ${total > l.length ? `<p class="fraca">Mostrando os ${l.length} de maior nota entre ${total}. Use os filtros do mapa para ver os outros.</p>` : ''}
    ${como()}${fontes()}`;
}
const como = () => `<details><summary>Como a nota é calculada</summary>
  <p>É uma média com pesos: conflitos e violência (25), estabilidade política (20), tensão no noticiário (15), alerta de viagem (15), economia (15) e condições de vida e desastres (10).</p>
  <p>Situações graves têm nota mínima. Guerra em curso leva a pelo menos 75; alerta de viagem máximo, a 65; alerta nível 3, a 45. Noticiário em escalada somado a outro sinal leva a 66.</p>
  <p class="fraca">É uma leitura automática, não uma previsão. O alerta de viagem reflete a visão do governo dos EUA, e a tensão no noticiário depende de quanto a imprensa fala de cada país.</p></details>`;
const fontes = () => `<details><summary>Fontes e última atualização</summary><table>${mundo.fontes.map(f => `<tr><td>${f.site ? `<a href="${esc(f.site)}" target="_blank" rel="noopener">${esc(f.nome)}</a>` : esc(f.nome)}${f.erro ? `<small>Falhou: ${esc(f.erro)}</small>` : ''}${f.aviso ? `<small>${esc(f.aviso)}</small>` : ''}</td><td>${f.puxando ? 'atualizando' : f.em ? quando(f.em) : f.erro ? 'sem dados' : 'na fila'}</td></tr>`).join('')}</table></details>`;

// ---------- Ficha do país ----------
function linhaSvg(pts, { alt = 44, min, max, corte } = {}) {
  if (pts.length < 2) return '';
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), a = min ?? Math.min(...ys), b = max ?? Math.max(...ys);
  const X = d3.scaleLinear([Math.min(...xs), Math.max(...xs)], [2, 298]), Y = d3.scaleLinear([a, b === a ? a + 1 : b], [alt - 3, 3]), ln = d3.line(p => X(p[0]), p => Y(p[1]));
  const real = corte == null ? pts : pts.filter(p => p[0] <= corte), prev = corte == null ? [] : pts.filter(p => p[0] >= corte);
  return `<svg class="linhas" viewBox="0 0 300 ${alt}" aria-hidden="true"><path d="${ln(real)}" fill="none" stroke="#9fe3d3" stroke-width="2"/>${prev.length > 1 ? `<path d="${ln(prev)}" fill="none" stroke="#9fe3d3" stroke-width="2" stroke-dasharray="3 4" opacity=".7"/>` : ''}</svg>`;
}
const corNota = v => CORES[v < 25 ? 'estavel' : v < 45 ? 'atencao' : v < 65 ? 'elevado' : 'critico'];

async function abrir(iso, doHash) {
  if (!porIso.has(iso)) return;
  if (escolhendo) { if (iso !== sel) comparar(sel, iso); return; }
  const eu = ++vez, P = $('#painel'), p0 = porIso.get(iso); sel = iso; sel2 = null; $('#dica').hidden = true;
  if (!doHash && location.hash !== '#' + iso) history.pushState(null, '', '#' + iso);
  pintar(); focar(iso);
  P.innerHTML = `<div class="topo"><div><h2>${esc(p0.nome)}</h2></div></div><p class="carga">Carregando a ficha…</p>`; P.scrollTop = 0;
  let f;
  try { f = await pegar('/api/pais/' + iso); } catch (e) { if (eu === vez) P.innerHTML = `<div class="topo"><div><h2>${esc(p0.nome)}</h2></div>${X}</div><p>Não deu para carregar a ficha (${esc(e.message)}). Toque no país para tentar de novo.</p>`; return; }
  if (eu !== vez) return;
  const r = f.risco, itens = new Map(f.grupos.flatMap(g => g.itens.map(i => [i.id, i]))), ano = new Date().getFullYear();
  const h = f.historico.map(([d, v]) => [Date.parse(d), v]);
  P.innerHTML = `
  <div class="topo"><div><h2>${bandeira(f.iso2)} ${esc(f.nome)}</h2><p class="fraca">${esc([f.capital.length ? 'Capital: ' + f.capital.join(', ') : '', f.regiao, f.soberano ? '' : 'território'].filter(Boolean).join(' · '))}</p></div>${X}</div>
  <div class="nota ${r.nivel || 'semdado'}"><strong>${r.nota ?? '–'}</strong><div><b>${r.nota == null ? 'Sem dados suficientes' : esc(nomeNivel(r.nivel))}</b><span>${r.nota == null ? 'Faltam fontes para dar uma nota confiável.' : `de 100${p0.var7 ? `, ${p0.var7 > 0 ? 'subiu' : 'caiu'} ${Math.abs(p0.var7)} em 7 dias` : ''}${r.pisos[0] ? `. Nota mínima aplicada: ${esc(r.pisos[0])}` : ''}`}</span></div></div>
  ${r.porque.length ? `<ul class="motivos">${r.porque.map(t => `<li>${esc(t[0].toUpperCase() + t.slice(1))}</li>`).join('')}</ul>` : r.nota != null ? '<p>Nenhum sinal de alerta forte nas fontes consultadas.</p>' : ''}
  <dl class="destaques">${DESTAQUES.map(k => itens.get(k)).filter(Boolean).map(i => `<div><dt>${esc(i.nome)}</dt><dd>${valor(i.v, i.un)}<small>${i.pos}º de ${i.de} · ${i.ano}${i.est ? ' (estimativa)' : ''}</small></dd></div>`).join('')}</dl>
  <button class="botao comp" type="button" data-comparar>Comparar com outro país</button>
  <h3>De onde vem a nota</h3>
  ${r.pilares.map(x => `<div class="barra"><span>${esc(x.nome)}</span><i>${x.nota == null ? '' : `<u style="width:${Math.max(3, x.nota)}%;background:${corNota(x.nota)}"></u>`}</i><em>${x.nota ?? '–'}</em></div>`).join('')}
  ${h.length > 2 ? `<p class="fraca">Nota desde ${dia(h[0][0])}</p>${linhaSvg(h, { min: 0, max: 100, alt: 60 })}` : ''}
  <h3>Notícias</h3><div id="noticias"><p class="carga">Buscando notícias…</p></div>
  ${f.ia ? '<div id="ia"><button class="botao" type="button" id="resumir">Resumir a situação com IA</button></div>' : ''}
  ${seguranca(f)}
  <h3>Todos os indicadores</h3>
  ${f.grupos.map(g => `<details${g.nome === 'Economia' ? ' open' : ''}><summary>${esc(g.nome)}</summary><table>${g.itens.map(i => `<tr><td>${esc(i.nome)}<small>${i.pos}º de ${i.de} · ${i.fonte}, ${i.ano}${i.est ? ' (estimativa)' : ''}</small>${i.serie ? linhaSvg(i.serie, { alt: 34, corte: ano }) : ''}</td><td><b>${valor(i.v, i.un)}</b></td></tr>`).join('')}</table></details>`).join('') || '<p class="fraca">Nenhum indicador disponível ainda.</p>'}
  ${f.grupos.some(g => g.itens.some(i => i.serie)) ? '<p class="fraca">Nos gráficos, o trecho pontilhado é projeção do FMI. A posição vai do maior valor para o menor.</p>' : ''}
  <h3>Sobre o país</h3><table>
    <tr><td>Área</td><td>${n(f.area, 0)} km²</td></tr>
    ${f.linguas.length ? `<tr><td>Línguas</td><td style="white-space:normal">${esc(f.linguas.join(', '))}</td></tr>` : ''}
    ${f.moedas.slice(0, 2).map(m => `<tr><td>${esc(m.nome)}</td><td>${m.porDolar && m.cod !== 'USD' ? `US$ 1 = ${n(m.porDolar, 2)}` : esc(m.cod)}${m.emReais && m.cod !== 'BRL' ? `<small>1 ${esc(m.cod)} = R$ ${m.emReais.toLocaleString('pt-BR', { maximumSignificantDigits: 3 })}</small>` : ''}</td></tr>`).join('')}
    <tr><td>Membro da ONU</td><td>${f.onu ? 'sim' : 'não'}</td></tr></table>
  ${f.fronteiras.length ? `<h3>Vizinhos</h3><div class="fichas">${f.fronteiras.filter(v => v.nome).map(v => `<button type="button" data-iso="${v.iso3}"><i style="background:${CORES[v.nivel] || SEM}"></i>${esc(v.nome)}</button>`).join('')}</div>` : ''}
  <div style="height:22px"></div>${como()}${fontes()}`;
  $('#resumir')?.addEventListener('click', () => resumir(iso));
  try {
    const l = await pegar('/api/noticias/' + iso); if (eu !== vez) return;
    const item = i => `<li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.titulo)}<small>${esc(i.fonte)}${i.data ? ' · ' + quando(i.data) : ''}${i.tenso ? ' · <span class="tenso">tensão</span>' : ''}</small></a></li>`;
    $('#noticias').innerHTML = l.length ? `<ul class="lista">${l.slice(0, 6).map(item).join('')}</ul>${l.length > 6 ? `<details><summary>Mais ${l.length - 6} notícias</summary><ul class="lista">${l.slice(6).map(item).join('')}</ul></details>` : ''}` : '<p class="fraca">Nenhuma notícia encontrada nos últimos dias.</p>';
  } catch { if (eu === vez) $('#noticias').innerHTML = '<p class="fraca">Não deu para buscar as notícias agora.</p>'; }
}
const X = '<button class="fechar" type="button" data-fechar aria-label="Fechar">×</button>';
function seguranca(f) {
  const c = f.conflito, b = [];
  if (c) {
    const meses = Object.entries(c.meses).sort(([a], [b]) => a < b ? -1 : 1).slice(-13), max = Math.max(...meses.map(m => m[1]), 1);
    b.push(`<p><b>${n(c.total, 0)} mortes</b> em ${n(c.eventos, 0)} episódios de violência organizada nos 12 meses até ${diaISO(c.ate)}.</p>
      <svg class="linhas" viewBox="0 0 300 92" role="img" aria-label="Mortes por mês">${meses.map(([m, v], i) => { const w = 300 / meses.length, a = v / max * 66; return `<rect x="${i * w + 1.5}" y="${70 - a}" width="${w - 3}" height="${Math.max(a, 1)}" rx="2" fill="#d8453e"><title>${m.slice(5)}/${m.slice(0, 4)}: ${n(v, 0)}</title></rect>${i % 3 === 0 ? `<text x="${i * w + 1.5}" y="87" font-size="12" fill="#a3b9ba">${m.slice(5)}/${m.slice(2, 4)}</text>` : ''}`; }).join('')}</svg>
      ${c.pares.length ? `<table>${c.pares.map(([p, v]) => `<tr><td>${esc(p.replace(/Government of /g, 'Governo: ').replace(/ - /, ' × ').replace(/Civilians/g, 'civis'))}</td><td><b>${n(v, 0)}</b></td></tr>`).join('')}</table>` : ''}`);
  }
  if (f.alerta) b.push(`<p>Alerta de viagem dos EUA: <a href="${esc(/^https?:/.test(f.alerta.link) ? f.alerta.link : '#')}" target="_blank" rel="noopener">nível ${f.alerta.nivel} de 4, ${['', 'precauções normais', 'cautela redobrada', 'reconsiderar a viagem', 'não viajar'][f.alerta.nivel]}</a>${f.alerta.data ? ` (${dia(f.alerta.data)})` : ''}.</p>`);
  for (const d of f.desastres) b.push(`<p>${esc(d.tipo)}, alerta ${esc(d.nivel)}${d.de ? `, desde ${diaISO(d.de)}` : ''}. ${/^https?:/.test(d.link) ? `<a href="${esc(d.link)}" target="_blank" rel="noopener">Relatório GDACS</a>` : ''}</p>`);
  if (f.eventos?.tipos.length) b.push(`<p class="fraca">Nas últimas 72 horas, a imprensa mundial registrou ${n(f.eventos.total, 0)} eventos no país. Os de tensão: ${f.eventos.tipos.map(t => `${esc(t.nome)} (${n(t.n, 0)})`).join(', ')}.</p>`);
  return b.length ? `<h3>Conflitos e alertas</h3>${b.join('')}` : '';
}
// ---------- Comparação ----------
function escolher2(liga) {
  escolhendo = liga; $('#escolha').hidden = !liga;
  if (liga) $('#escolha span').textContent = `Comparar ${porIso.get(sel).nome} com: toque no mapa ou busque um país`;
  bus.placeholder = liga ? 'Buscar o segundo país' : 'Buscar país';
}
const parHash = h => { const [a, b, x] = h.split('-'); return !x && a !== b && porIso?.has(a) && porIso.has(b) ? [a, b] : null; };
const CA = '#ffffff', CB = '#9fe3d3';
function duasLinhas(a, b, ano) {
  const pts = [...a, ...b], X = d3.scaleLinear(d3.extent(pts, p => p[0]), [2, 298]), Y = d3.scaleLinear(d3.extent(pts, p => p[1]), [57, 5]), ln = d3.line(p => X(p[0]), p => Y(p[1]));
  const um = (l, c) => `<path d="${ln(l.filter(p => p[0] <= ano)) || ''}" fill="none" stroke="${c}" stroke-width="2"/><path d="${ln(l.filter(p => p[0] >= ano)) || ''}" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="3 4" opacity=".7"/>`;
  const [i, f] = X.domain();
  return `<svg class="linhas" viewBox="0 0 300 76" aria-hidden="true">${um(a, CA)}${um(b, CB)}<text x="2" y="73" font-size="12" fill="#a3b9ba">${i}</text><text x="298" y="73" font-size="12" text-anchor="end" fill="#a3b9ba">${f}</text></svg>`;
}
async function comparar(a, b, doHash) {
  if (!porIso.has(a) || !porIso.has(b) || a === b) return;
  escolher2(false);
  const eu = ++vez, P = $('#painel'), h = `#${a}-${b}`; sel = a; sel2 = b; $('#dica').hidden = true;
  if (!doHash && location.hash !== h) history.pushState(null, '', h);
  pintar(); focar(a, b);
  P.innerHTML = `<h2>${esc(porIso.get(a).nome)} e ${esc(porIso.get(b).nome)}</h2><p class="carga">Comparando…</p>`; P.scrollTop = 0;
  let F;
  try { F = await Promise.all([a, b].map(i => pegar('/api/pais/' + i))); }
  catch (e) { if (eu === vez) { P.innerHTML = `<div class="topo"><div><h2>Não deu para comparar</h2></div>${X}</div><p>${esc(e.message)}</p><button class="botao" type="button">Tentar de novo</button>`; P.querySelector('.botao').onclick = () => comparar(a, b, true); } return; }
  if (eu !== vez) return;
  const itens = F.map(f => new Map(f.grupos.flatMap(g => g.itens.map(i => [i.id, i])))), ano = new Date().getFullYear();
  const grupos = []; // mantém a ordem dos grupos mesmo quando só um dos países tem o dado
  for (const f of F) for (const g of f.grupos) { let x = grupos.find(x => x.nome === g.nome); if (!x) grupos.push(x = { nome: g.nome, ids: [] }); for (const i of g.itens) if (!x.ids.includes(i.id)) x.ids.push(i.id); }
  const vit = [0, 0]; let comuns = 0;
  const linha = id => {
    const [x, y] = itens.map(m => m.get(id)), i = x || y; let g = -1;
    if (x && y && i.bom) { comuns++; if (x.v !== y.v) { g = (x.v > y.v) === (i.bom > 0) ? 0 : 1; vit[g]++; } }
    const cel = (v, k) => `<td class="${g === k ? 'melhor' : ''}">${v ? `<b>${valor(v.v, v.un)}</b>${g === k ? '<span class="so-leitor"> (melhor)</span>' : ''}<small>${v.ano}${v.est ? ' est.' : ''}</small>` : '<span class="fraca">sem dado</span>'}</td>`;
    const graf = x?.serie?.length > 1 && y?.serie?.length > 1 && ['pibCresc', 'pibPc', 'inflacao', 'divida', 'desemprego'].includes(id);
    return `<tr class="rot"><th colspan="2" scope="rowgroup">${esc(i.nome)}</th></tr><tr>${cel(x, 0)}${cel(y, 1)}</tr>${graf ? `<tr class="graf"><td colspan="2">${duasLinhas(x.serie, y.serie, ano)}</td></tr>` : ''}`;
  };
  const tabelas = grupos.map((g, i) => `<details${i < 2 ? ' open' : ''}><summary>${esc(g.nome)}</summary><table class="dupla">${g.ids.map(linha).join('')}</table></details>`).join('');
  const nomes = F.map(f => esc(f.nome)), cab = `<div class="par cab"><b><i style="background:${CA}"></i>${nomes[0]}</b><b><i style="background:${CB}"></i>${nomes[1]}</b></div>`;
  const nivelAl = f => f.alerta ? `<b>nível ${f.alerta.nivel} de 4</b>` : '<span class="fraca">sem alerta listado</span>';
  const dupla = (t, fn) => `<tr class="rot"><th colspan="2" scope="rowgroup">${t}</th></tr><tr>${F.map(f => `<td>${fn(f)}</td>`).join('')}</tr>`;
  P.innerHTML = `
  <div class="topo"><div><h2>${nomes[0]} e ${nomes[1]}</h2></div>${X}</div>
  ${cab}
  <div class="par">${F.map(f => { const r = f.risco; return `<div class="nota mini ${r.nivel || 'semdado'}"><strong>${r.nota ?? '–'}</strong><b>${esc(nomeNivel(r.nivel))}</b></div>`; }).join('')}</div>
  <p class="fraca">Nota de risco de 0 a 100: quanto maior, mais risco.</p>
  <div class="par">${F.map(f => `<div><ul class="motivos">${f.risco.porque.slice(0, 3).map(t => `<li>${esc(t[0].toUpperCase() + t.slice(1))}</li>`).join('') || '<li>Nenhum sinal de alerta forte</li>'}</ul></div>`).join('')}</div>
  <p class="acoes"><button class="botao leve" type="button" data-trocar>Trocar o segundo país</button></p>
  <h3>Risco por área</h3>
  ${F[0].risco.pilares.map((x, i) => { const y = F[1].risco.pilares[i]; return `<div class="pilar"><span>${esc(x.nome)}</span>${[x, y].map((z, k) => `<div><i>${z.nota == null ? '' : `<u style="width:${Math.max(2, z.nota)}%;background:${k ? CB : CA}"></u>`}</i><em>${z.nota ?? '–'}</em></div>`).join('')}</div>`; }).join('')}
  <h3>Conflitos e alertas</h3>
  <table class="dupla">${dupla('Mortes em conflitos em 12 meses', f => f.conflito ? `<b>${n(f.conflito.total, 0)}</b>` : mundo.fontes.find(x => x.id === 'ucdp')?.em ? '<b>nenhuma registrada</b>' : '<span class="fraca">sem dado</span>')}${dupla('Alerta de viagem dos EUA', nivelAl)}${dupla('Desastres recentes', f => f.desastres.length ? esc([...new Set(f.desastres.map(d => d.tipo))].join(', ')) : 'nenhum')}</table>
  <h3>Indicadores</h3>
  ${comuns ? `<p>${vit[0] === vit[1] ? `Empate: cada um vai melhor em ${vit[0]}` : `${nomes[vit[0] > vit[1] ? 0 : 1]} vai melhor em ${Math.max(...vit)}, e ${nomes[vit[0] > vit[1] ? 1 : 0]}, em ${Math.min(...vit)}`} dos ${comuns} indicadores em que faz sentido dizer qual é melhor.</p>` : ''}
  <div class="grude">${cab}</div>
  ${tabelas || '<p class="fraca">Nenhum indicador disponível ainda.</p>'}
  <p class="fraca">O ponto verde marca o melhor valor. Os anos podem ser diferentes entre os países. Nos gráficos, o trecho pontilhado é projeção do FMI.</p>
  <div class="par">${F.map((f, i) => `<button class="botao leve" type="button" data-iso="${f.iso3}">Ver ${nomes[i]}</button>`).join('')}</div>`;
}
async function resumir(iso) {
  const c = $('#ia'), eu = vez; c.innerHTML = '<p class="carga">A IA está lendo os dados e as manchetes. Pode levar até um minuto…</p>';
  try { const r = await pegar('/api/resumo/' + iso, { method: 'POST' }); if (eu === vez) c.innerHTML = `<p class="texto">${esc(r.texto)}</p><p class="fraca">Escrito por IA (${esc(r.modelo)}), ${quando(r.em)}. Pode conter erros.</p>`; }
  catch (e) { if (eu !== vez) return; c.innerHTML = `<p>${esc(e.message)}</p><button class="botao" type="button">Tentar de novo</button>`; c.querySelector('button').onclick = () => resumir(iso); }
}
function fechar(doHash) {
  vez++; escolher2(false); sel = sel2 = null; if (!doHash && location.hash) history.pushState(null, '', location.pathname);
  svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity); pintar(); inicio(); $('#painel').scrollTop = 0;
}
$('#painel').onclick = e => { const b = e.target.closest('[data-iso]'); if (e.target.closest('[data-comparar],[data-trocar]')) { escolher2(true); if (matchMedia('(min-width:821px)').matches) bus.focus(); } else if (b) abrir(b.dataset.iso); else if (e.target.closest('[data-fechar]')) fechar(); };
$('#inicio').onclick = () => { filtro = null; fechar(); };
$('#cancelar').onclick = () => escolher2(false);
addEventListener('popstate', () => { const i = location.hash.slice(1), par = parHash(i); if (sel) escolher2(false); if (par) comparar(...par, true); else if (porIso?.has(i)) abrir(i, true); else fechar(true); });
addEventListener('keydown', e => { if (e.key !== 'Escape' || !sel) return; if (escolhendo) escolher2(false); else if (document.activeElement !== $('#busca')) fechar(); });
$('#mais').onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1.8);
$('#menos').onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.8);

// ---------- Busca e camadas ----------
const bus = $('#busca'), ach = $('#achados'); let pos = 0;
function achar() {
  const q = semAcento(bus.value.trim());
  const l = !q ? [] : mundo.paises.map(p => [p, Math.min(...[p.nome, p.en, p.iso3].map(x => { const i = semAcento(x).indexOf(q); return i < 0 ? 99 : i; }))]).filter(x => x[1] < 99).sort((a, b) => a[1] - b[1] || b[0].soberano - a[0].soberano || a[0].nome.localeCompare(b[0].nome)).slice(0, 8);
  pos = 0; ach.hidden = !q; bus.setAttribute('aria-expanded', !!q);
  ach.innerHTML = l.map(([p], i) => `<li role="option" data-iso="${p.iso3}" aria-selected="${i === 0}">${bandeira(p.iso2)} ${esc(p.nome)}</li>`).join('') || '<li>Nenhum país com esse nome</li>';
}
bus.oninput = achar;
bus.onkeydown = e => {
  const l = [...ach.querySelectorAll('[data-iso]')];
  if (e.key === 'Escape') { bus.value = ''; achar(); return; }
  if (!l.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pos = (pos + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; l.forEach((x, i) => x.setAttribute('aria-selected', i === pos)); }
  if (e.key === 'Enter') escolher(l[pos].dataset.iso);
};
const escolher = i => { bus.value = ''; achar(); bus.blur(); abrir(i); };
ach.onpointerdown = e => { e.preventDefault(); };
ach.onclick = e => { const l = e.target.closest('[data-iso]'); if (l) escolher(l.dataset.iso); };
bus.onblur = () => { ach.hidden = true; bus.setAttribute('aria-expanded', false); };
bus.onfocus = () => bus.value && achar();
$('#camada').innerHTML = CAMADAS.map(c => `<option value="${c.id}">Mapa: ${c.nome}</option>`).join('');
$('#camada').onchange = e => { camada = e.target.value; filtro = null; pintar(); if (!sel) inicio(); };

// ---------- Carga e atualização ----------
async function carregar() {
  const m = await pegar('/api/mundo');
  m.porNum = new Map(m.paises.filter(p => p.num).map(p => [p.num, p.iso3]));
  mundo = m; porIso = new Map(m.paises.map(p => [p.iso3, p]));
  const falta = m.fontes.filter(f => !f.em), av = $('#aviso');
  av.hidden = !falta.length;
  av.textContent = `Primeira coleta em andamento: ${m.fontes.length - falta.length} de ${m.fontes.length} fontes prontas. As cores ainda vão mudar.`;
  if (falta.every(f => f.erro)) av.textContent = `Sem resposta de: ${falta.map(f => f.nome).join(', ')}. Nova tentativa em até 30 minutos.`;
  setTimeout(renovar, falta.some(f => !f.erro) ? 10e3 : 5 * 60e3);
}
async function renovar() {
  try { await carregar(); pintar(); if (!sel) { const y = $('#painel').scrollTop, ab = [...document.querySelectorAll('#painel details')].map(d => d.open); inicio(); document.querySelectorAll('#painel details').forEach((d, i) => d.open = ab[i]); $('#painel').scrollTop = y; } }
  catch { setTimeout(renovar, 30e3); }
}
(async () => {
  try {
    const [, t] = await Promise.all([carregar(), pegar('/vendor/mapa.json')]);
    terras = topojson.feature(t, t.objects.countries).features.filter(f => f.properties.name !== 'Antarctica').map(f => ({ f, iso3: doMapa(f), principal: !['N. Cyprus', 'Somaliland'].includes(f.properties.name) }));
    new ResizeObserver(() => { const m = L; desenhar(); if (m && m !== L) sel ? focar(...[sel, sel2].filter(Boolean)) : svg.call(zoom.transform, d3.zoomIdentity); }).observe($('.mapa'));
    desenhar(); inicio();
    const i = location.hash.slice(1), par = parHash(i); if (par) comparar(...par, true); else if (porIso.has(i)) abrir(i, true);
  } catch (e) { $('#painel').innerHTML = `<h2>Não carregou</h2><p>${esc(e.message)}. Confira se o serviço está no ar e recarregue a página.</p>`; }
})();
