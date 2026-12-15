import { FONT_FACE_CSS } from './fonts.js';
import { COBERTURA_PADRAO, imagemValida } from './validate.js';

// TODO texto vindo do usuário passa por esc() antes de entrar no HTML.
export const esc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

const TZ = 'America/Sao_Paulo';
export const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const dataLonga = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: TZ });
const anoDe = (d) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: TZ }).format(new Date(d));

export const numeroCertificado = (s) => `CERT-${anoDe(s.emitido_em || Date.now())}-${s.protocolo}`;

// Só aceita imagens em data URL (png/jpeg/webp) já validadas; qualquer outra coisa é descartada.
const img = (src, alt, cls) => (src && imagemValida(src) && src !== '' ? `<img class="${cls}" src="${src}" alt="${esc(alt)}">` : '');

const CSS = `
@page { size: A4; margin: 12mm 20mm; }
*,*::before,*::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { color: #1b2433; font-family: 'EB Garamond', Georgia, 'Times New Roman', serif; font-size: 13px; line-height: 1.4;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.paper { width: 210mm; min-height: 297mm; padding: 12mm 20mm; background: #fff; display: flex; flex-direction: column; }
.top { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding-bottom: 8px; margin-bottom: 12px;
  border-bottom: 3px double #b08d3c; min-height: 56px; }
.top .logo { max-height: 56px; max-width: 210px; object-fit: contain; }
.top .marca { font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; font-size: 22px; color: #1f3358; }
.top .emp { text-align: right; font-size: 12.5px; line-height: 1.4; color: #4a5568; }
.top .emp strong { color: #1f3358; font-weight: 600; font-size: 13.5px; }
h1 { font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; text-align: center; font-size: 26px;
  letter-spacing: .14em; margin: 0; color: #1f3358; }
.sub { text-align: center; font-size: 14px; font-style: italic; color: #4a5568; }
.num { text-align: center; font-size: 13px; letter-spacing: .06em; color: #8a6e30; margin: 2px 0 8px; font-weight: 600; }
h2 { font-size: 12.5px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: #1f3358;
  border-bottom: 1px solid #cfd5df; padding-bottom: 2px; margin: 11px 0 6px; break-after: avoid; }
dl { display: grid; grid-template-columns: 150px 1fr; gap: 2px 14px; margin: 0; }
dt { color: #4a5568; } dd { margin: 0; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 1px solid #cfd5df; padding: 4px 7px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { background: #eef1f6; font-weight: 600; color: #1f3358; }
td.r, th.r { text-align: right; white-space: nowrap; }
tr.total td { background: #f7f4ea; font-weight: 600; }
.pre { white-space: pre-line; overflow-wrap: anywhere; }
.fim { margin-top: auto; padding-top: 12px; break-inside: avoid; }
.assina { text-align: center; break-inside: avoid; }
.assina .data { margin-bottom: 2px; }
.assina .data.pend { color: #a86a10; font-style: italic; }
.assina img.ass { max-height: 54px; max-width: 240px; display: block; margin: 0 auto -8px; position: relative; }
.assina .espaco { height: 44px; }
.assina .linha { width: 270px; border-top: 1px solid #1b2433; margin: 0 auto 3px; }
.assina .nome { font-weight: 600; }
.rodape { margin-top: 10px; padding-top: 6px; border-top: 1px solid #e1e5ec; font-size: 11.5px; color: #6b7585; text-align: center; overflow-wrap: anywhere; }
.wm { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 5; }
.wm span { transform: rotate(-32deg); font-size: 58px; letter-spacing: .12em; color: rgba(176,141,60,.16); font-weight: 600; white-space: nowrap; }
@media print { .paper { width: auto; min-height: 270mm; padding: 0; } }
`;

const fmtExtra = (x) => {
  if (x.tipo === 'date') return esc(dataBR(x.valor));
  if (x.tipo === 'number') { const n = Number(x.valor); return esc(Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 6 }) : x.valor); }
  return esc(x.valor);
};

export function htmlCertificado(s, obras, cfg) {
  const emitido = s.status === 'emitido';
  const c = cfg || {};
  const linhas = obras.map((o, i) => `<tr><td>${i + 1}</td>
    <td><strong>${esc(o.titulo)}</strong><br>${esc(o.artista)}${o.ano ? ', ' + esc(o.ano) : ''}</td>
    <td>${esc(o.tecnica)}${o.dimensoes ? (o.tecnica ? '<br>' : '') + esc(o.dimensoes) : ''}</td>
    <td class="r">${brl(o.valor)}</td></tr>`).join('');

  const extras = (Array.isArray(s.extras) ? s.extras : []).filter((x) => x && x.pdf && x.valor);
  const blocoExtras = extras.length
    ? `<h2>Informações adicionais</h2><dl>${extras.map((x) => `<dt>${esc(x.rotulo)}</dt><dd class="pre">${fmtExtra(x)}</dd>`).join('')}</dl>`
    : '';

  const logo = img(c.logo, 'Logo', 'logo');
  const topo = `<div class="top">${logo || `<span class="marca">${esc(c.nome || 'Seguradora')}</span>`}
    <div class="emp"><strong>${esc(c.nome || '')}</strong><br>${esc(c.reg || '')}<br>${esc(c.end || '')}</div></div>`;

  const dataEmissao = emitido && s.emitido_em
    ? `<div class="data">${esc(dataLonga(s.emitido_em))}</div>`
    : `<div class="data pend">[Data de emissão: preenchida ao emitir]</div>`;
  const assinatura = img(c.assinatura, 'Assinatura', 'ass') || '<div class="espaco"></div>';

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(numeroCertificado(s))}</title>
<style>${FONT_FACE_CSS}
${CSS}</style></head>
<body>
${emitido ? '' : '<div class="wm"><span>PRÉVIA · NÃO EMITIDO</span></div>'}
<div class="paper">
  ${topo}
  <h1>CERTIFICADO DE SEGURO</h1>
  <div class="sub">Seguro de Obras de Arte</div>
  <div class="num">Nº ${esc(numeroCertificado(s))}</div>

  <h2>Segurado</h2>
  <dl>
    <dt>Nome / Razão social</dt><dd>${esc(s.segurado_nome)}</dd>
    <dt>CPF / CNPJ</dt><dd>${esc(s.segurado_doc)}</dd>
    <dt>Endereço</dt><dd>${esc(s.segurado_endereco)}</dd>
    ${s.beneficiario ? `<dt>Beneficiário</dt><dd>${esc(s.beneficiario)}</dd>` : ''}
  </dl>

  <h2>Seguro</h2>
  <dl>
    ${s.apolice ? `<dt>Apólice nº</dt><dd>${esc(s.apolice)}</dd>` : ''}
    <dt>Vigência</dt><dd>${dataBR(s.vigencia_inicio)} a ${dataBR(s.vigencia_fim)}</dd>
    <dt>Finalidade</dt><dd>${esc(s.finalidade)}</dd>
    <dt>Local do risco</dt><dd>${esc(s.local_risco)}</dd>
  </dl>

  ${blocoExtras}

  <h2>Obras seguradas</h2>
  <table>
    <thead><tr><th style="width:40px">Nº</th><th>Obra / Artista / Ano</th><th>Técnica / Dimensões</th><th class="r" style="width:118px">Valor segurado</th></tr></thead>
    <tbody>${linhas}
    <tr class="total"><td colspan="3" class="r">Total segurado</td><td class="r">${brl(s.valor_total)}</td></tr></tbody>
  </table>

  <h2>Coberturas e condições</h2>
  <div class="pre">${esc(c.cob || COBERTURA_PADRAO)}</div>
  ${s.observacoes ? `<h2>Observações</h2><div class="pre">${esc(s.observacoes)}</div>` : ''}

  <div class="fim">
    <div class="assina">
      ${dataEmissao}
      ${assinatura}
      <div class="linha"></div>
      <div><span class="nome">${esc(c.sigNome || 'Signatário')}</span>${c.sigCargo ? ' · ' + esc(c.sigCargo) : ''}</div>
      <div>${esc(c.nome || '')}</div>
    </div>
    ${c.rod ? `<div class="rodape">${esc(c.rod)}</div>` : ''}
  </div>
</div>
</body></html>`;
}
