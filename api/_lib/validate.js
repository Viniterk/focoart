// Validação e normalização de dados. TODA entrada passa por aqui no servidor.
import crypto from 'node:crypto';

export const FINALIDADES = ['Acervo / guarda', 'Exposição', 'Transporte', 'Empréstimo', 'Financiamento / garantia', 'Outra'];

// Remove caracteres de controle, apara espaços e limita o tamanho.
export function txt(v, max) {
  let s = typeof v === 'string' ? v : (typeof v === 'number' ? String(v) : '');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return s.slice(0, max);
}

export function dataValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function emailValido(s) {
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

// Aceita número ou texto no formato brasileiro ("1.500,50") ou internacional ("1500.50").
export function numeroBR(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  let s = v.replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const arred = (n) => Math.round(n * 100) / 100;

export function validaSolicitacao(b, campos = []) {
  const erros = {};
  const d = {
    segurado_nome: txt(b.segurado, 200),
    segurado_doc: txt(b.doc, 32),
    segurado_endereco: txt(b.endereco, 300),
    segurado_email: txt(b.email, 254).toLowerCase(),
    segurado_tel: txt(b.tel, 40),
    apolice: txt(b.apolice, 60),
    finalidade: txt(b.finalidade, 60),
    vigencia_inicio: txt(b.ini, 10),
    vigencia_fim: txt(b.fim, 10),
    local_risco: txt(b.local, 400),
    beneficiario: txt(b.benef, 200),
    observacoes: txt(b.obs, 3000)
  };
  if (!d.segurado_nome) erros.segurado = 'Informe o nome ou razão social.';
  if (d.segurado_doc.length < 5) erros.doc = 'Informe o CPF ou CNPJ.';
  if (!d.segurado_endereco) erros.endereco = 'Informe o endereço.';
  if (!emailValido(d.segurado_email)) erros.email = 'Informe um e-mail válido.';
  if (!FINALIDADES.includes(d.finalidade)) erros.finalidade = 'Escolha a finalidade.';
  const iniOk = dataValida(d.vigencia_inicio);
  const fimOk = dataValida(d.vigencia_fim);
  if (!iniOk) erros.ini = 'Informe uma data de início válida.';
  if (!fimOk) erros.fim = 'Informe uma data de fim válida.';
  if (iniOk && fimOk && d.vigencia_fim <= d.vigencia_inicio) erros.fim = 'O fim da vigência deve ser posterior ao início.';
  if (!d.local_risco) erros.local = 'Informe onde as obras ficarão.';

  const obrasIn = Array.isArray(b.obras) ? b.obras : [];
  if (obrasIn.length < 1) erros.obras = 'Inclua pelo menos uma obra.';
  if (obrasIn.length > 200) erros.obras = 'No máximo 200 obras por solicitação.';
  const obras = [];
  obrasIn.slice(0, 200).forEach((o, i) => {
    o = o && typeof o === 'object' ? o : {};
    const v = numeroBR(o.valor);
    const ob = {
      titulo: txt(o.titulo, 300), artista: txt(o.artista, 200), ano: txt(o.ano, 20),
      tecnica: txt(o.tecnica, 300), dim: txt(o.dim, 120), valor: Number.isFinite(v) ? arred(v) : NaN
    };
    if (!ob.titulo || !ob.artista) erros[`obra_${i}`] = `Obra ${i + 1}: informe título e artista.`;
    else if (!(ob.valor > 0) || ob.valor > 1e12) erros[`obra_${i}`] = `Obra ${i + 1}: informe um valor segurado maior que zero.`;
    obras.push(ob);
  });
  d.valor_total = arred(obras.reduce((a, o) => a + (Number.isFinite(o.valor) ? o.valor : 0), 0));
  if (d.valor_total > 1e13) erros.obras = 'Valor total acima do permitido.';
  const ex = validaExtras(campos, b.extras);
  Object.assign(erros, ex.erros);
  return { erros, ok: Object.keys(erros).length === 0, dados: d, obras, extras: ex.extras };
}

/* ---------- Campos extras do formulário (definidos manualmente pela seguradora) ---------- */
export const TIPOS_CAMPO = ['text', 'textarea', 'number', 'date', 'select'];
export const MAX_CAMPOS = 20;
const ID_CAMPO_RE = /^[a-z0-9]{3,16}$/;

// Valida a lista de campos definida em "Configurações do modelo".
export function validaCampos(entrada) {
  const erros = {};
  if (entrada === undefined || entrada === null) return { erros, ok: true, campos: [] };
  if (!Array.isArray(entrada)) return { erros: { campos: 'Lista de campos inválida.' }, ok: false, campos: [] };
  if (entrada.length > MAX_CAMPOS) erros.campos = `No máximo ${MAX_CAMPOS} campos extras.`;
  const usados = new Set();
  const campos = [];
  entrada.slice(0, MAX_CAMPOS).forEach((c, i) => {
    c = c && typeof c === 'object' ? c : {};
    let id = typeof c.id === 'string' && ID_CAMPO_RE.test(c.id) && !usados.has(c.id) ? c.id : '';
    while (!id || usados.has(id)) id = crypto.randomBytes(4).toString('hex');
    usados.add(id);
    const rotulo = txt(c.rotulo, 80);
    const tipo = TIPOS_CAMPO.includes(c.tipo) ? c.tipo : 'text';
    let opcoes = [];
    if (tipo === 'select') {
      const bruto = Array.isArray(c.opcoes) ? c.opcoes : String(c.opcoes || '').split(/[\n,;]/);
      opcoes = [...new Set(bruto.map((o) => txt(o, 60)).filter(Boolean))].slice(0, 30);
      if (opcoes.length < 2) erros[`campo_${i}`] = `Campo ${i + 1}: informe pelo menos 2 opções para a lista.`;
    }
    if (!rotulo) erros[`campo_${i}`] = `Campo ${i + 1}: informe o nome do campo.`;
    campos.push({ id, rotulo, tipo, obrig: c.obrig === true, pdf: c.pdf === true, opcoes });
  });
  return { erros, ok: Object.keys(erros).length === 0, campos };
}

// Valida os valores enviados pelo segurado para os campos extras.
// Devolve a lista já com rótulo/tipo "congelados" (mudar o campo depois não altera solicitações antigas).
export function validaExtras(campos, entrada) {
  const erros = {};
  const e = entrada && typeof entrada === 'object' && !Array.isArray(entrada) ? entrada : {};
  const extras = [];
  for (const c of Array.isArray(campos) ? campos : []) {
    const k = `extra_${c.id}`;
    const raw = e[c.id];
    let v = '';
    if (c.tipo === 'number') {
      const t = txt(raw, 40);
      if (t) { const n = numeroBR(t); if (!Number.isFinite(n) || Math.abs(n) > 1e15) erros[k] = 'Informe um número válido.'; else v = String(n); }
    } else if (c.tipo === 'date') {
      const t = txt(raw, 10);
      if (t) { if (dataValida(t)) v = t; else erros[k] = 'Informe uma data válida.'; }
    } else if (c.tipo === 'select') {
      const t = txt(raw, 60);
      if (t) { if ((c.opcoes || []).includes(t)) v = t; else erros[k] = 'Escolha uma das opções da lista.'; }
    } else {
      v = txt(raw, c.tipo === 'textarea' ? 2000 : 200);
    }
    if (!v && !erros[k] && c.obrig) erros[k] = 'Preencha este campo.';
    if (v) extras.push({ id: c.id, rotulo: c.rotulo, tipo: c.tipo, valor: v, pdf: c.pdf === true });
  }
  return { erros, extras };
}

/* ---------- Configurações do modelo da seguradora ---------- */
export const COBERTURA_PADRAO =
  'Cobertura: danos materiais às obras descritas, causados por incêndio, raio, explosão, roubo, furto qualificado, danos durante manuseio, transporte e exposição, e danos por água.\n' +
  'Exclusões: desgaste natural, vício próprio, restauros não autorizados, guerra, atos de terrorismo e demais riscos previstos nas Condições Gerais da apólice.\n' +
  'O valor segurado de cada obra é o declarado pelo segurado e aceito pela seguradora.';

const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const imagemValida = (s) => s === '' || (typeof s === 'string' && s.length <= 450000 && IMG_RE.test(s));

export function validaConfig(b) {
  const erros = {};
  const c = {
    nome: txt(b.nome, 200), reg: txt(b.reg, 150), end: txt(b.end, 400),
    sigNome: txt(b.sigNome, 150), sigCargo: txt(b.sigCargo, 150),
    cob: txt(b.cob, 8000), rod: txt(b.rod, 400),
    logo: typeof b.logo === 'string' ? b.logo : '', assinatura: typeof b.assinatura === 'string' ? b.assinatura : ''
  };
  const vc = validaCampos(b.campos);
  Object.assign(erros, vc.erros);
  c.campos = vc.campos;
  if (!imagemValida(c.logo)) erros.logo = 'Logo inválida (use PNG, JPG ou WEBP de até ~300 KB).';
  if (!imagemValida(c.assinatura)) erros.assinatura = 'Assinatura inválida (use PNG, JPG ou WEBP de até ~300 KB).';
  return { erros, ok: Object.keys(erros).length === 0, config: c };
}

/* ---------- Normalização do que a IA devolve na importação ---------- */
export function normalizaImportacao(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const dataIso = (s) => { s = txt(s, 10); return dataValida(s) ? s : ''; };
  const fin = FINALIDADES.find((f) => f.toLowerCase() === txt(o.finalidade, 60).toLowerCase()) || '';
  const obras = (Array.isArray(o.obras) ? o.obras : []).slice(0, 200)
    .map((x) => {
      x = x && typeof x === 'object' ? x : {};
      const v = numeroBR(x.valor);
      return { titulo: txt(x.titulo, 300), artista: txt(x.artista, 200), ano: txt(x.ano, 20),
        tecnica: txt(x.tecnica, 300), dim: txt(x.dim, 120), valor: Number.isFinite(v) && v > 0 ? arred(v) : '' };
    })
    .filter((x) => x.titulo || x.artista);
  return {
    segurado: txt(o.segurado, 200), doc: txt(o.doc, 32), endereco: txt(o.endereco, 300),
    email: emailValido(txt(o.email, 254)) ? txt(o.email, 254).toLowerCase() : '', tel: txt(o.tel, 40),
    apolice: txt(o.apolice, 60), finalidade: fin, ini: dataIso(o.ini), fim: dataIso(o.fim),
    local: txt(o.local, 400), benef: txt(o.benef, 200), obs: txt(o.obs, 3000), obras
  };
}
