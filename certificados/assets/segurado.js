import { $, $$, h, api, brl, dataBR, usuarioLogado, montaTopo, mostraStatus, reduzImagem, baixaPdf } from './common.js';

const MAX_ARQUIVO = 4 * 1024 * 1024;
const EXT_OK = ['xlsx', 'csv', 'tsv', 'docx', 'pdf', 'txt', 'md', 'json', 'png', 'jpg', 'jpeg', 'webp'];

/* ---------- Início: decide entre login e área do segurado ---------- */
const usuario = await usuarioLogado();
$('#carregando').hidden = true;
montaTopo(usuario);
if (!usuario) iniciaAuth(); else iniciaApp(usuario);

/* ---------- Login / cadastro ---------- */
function iniciaAuth() {
  $('#v-auth').hidden = false;
  $$('[data-auth]').forEach((b) => b.addEventListener('click', () => {
    const criar = b.dataset.auth === 'criar';
    $$('[data-auth]').forEach((x) => x.classList.toggle('ativa', x === b));
    $('#f-entrar').hidden = criar; $('#f-criar').hidden = !criar;
  }));
  // Link de convite (?convite=XXXX-XXXX): abre "Criar conta" com o código preenchido.
  const codigo = new URLSearchParams(location.search).get('convite');
  if (codigo) {
    $('#c-convite').value = codigo.slice(0, 20);
    $('[data-auth="criar"]').click();
    history.replaceState(null, '', location.pathname);
  }
  const enviar = (form, msg, acao, dados) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = $(msg); mostraStatus(m, 'Aguarde…');
    try { await api(`/api/auth?action=${acao}`, { method: 'POST', json: dados() }); location.reload(); }
    catch (err) { mostraStatus(m, err.message, 'erro'); }
  });
  enviar($('#f-entrar'), '#auth-msg-entrar', 'login', () => ({ email: $('#e-email').value, senha: $('#e-senha').value }));
  enviar($('#f-criar'), '#auth-msg-criar', 'register', () => ({ convite: $('#c-convite').value, nome: $('#c-nome').value, email: $('#c-email').value, senha: $('#c-senha').value }));
}

/* ---------- Área logada ---------- */
function iniciaApp(u) {
  $('#v-app').hidden = false;
  if (u.papel === 'seguradora') $('#aviso-seguradora').hidden = false;

  const aba = (nome) => {
    $$('[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
    $('#p-nova').hidden = nome !== 'nova'; $('#p-minhas').hidden = nome !== 'minhas';
    if (nome === 'minhas') carregaLista();
  };
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => aba(b.dataset.aba)));
  $('#ver-minhas').addEventListener('click', () => aba('minhas'));
  $('#atualizar').addEventListener('click', carregaLista);
  if (location.hash === '#minhas') aba('minhas');
  $('#nova-outra').addEventListener('click', () => { limpaForm(); $('#confirmacao').hidden = true; $('#bloco-form').hidden = false; window.scrollTo(0, 0); });

  // Pré-preenche com os dados da conta (o segurado pode trocar).
  $('#segurado').value = u.nome || ''; $('#email').value = u.email || '';

  /* ----- Obras (lista dinâmica) ----- */
  const campoObra = (rotulo, chave, extra = {}, cls = '') => h('div', { class: 'campo ' + cls },
    h('label', {}, rotulo, extra.required ? h('span', { class: 'obrig' }, ' *') : null),
    h('input', { 'data-k': chave, maxlength: extra.maxlength || 300, type: extra.type, step: extra.step, min: extra.min, placeholder: extra.ph, inputmode: extra.inputmode, required: extra.required }));
  function addObra(v = {}) {
    const n = $$('.obra').length + 1;
    const card = h('div', { class: 'obra' },
      h('div', { class: 'cab' }, h('span', { class: 'num' }, `Obra ${n}`), h('button', { type: 'button', class: 'link-remover', onclick: () => { if ($$('.obra').length > 1) { card.remove(); renumera(); total(); } } }, 'Remover')),
      h('div', { class: 'grid6' },
        campoObra('Título da obra', 'titulo', { required: true }, 'c3'),
        campoObra('Artista', 'artista', { required: true, maxlength: 200 }, 'c3'),
        campoObra('Ano', 'ano', { maxlength: 20 }),
        campoObra('Técnica / material', 'tecnica', {}, 'c2'),
        campoObra('Dimensões', 'dim', { maxlength: 120, ph: 'A x L x P cm' }),
        campoObra('Valor segurado (R$)', 'valor', { required: true, type: 'number', step: '0.01', min: '0', inputmode: 'decimal' }, 'c2')));
    card.querySelectorAll('input').forEach((i) => { i.value = v[i.dataset.k] ?? ''; i.addEventListener('input', () => { i.classList.remove('auto'); total(); }); });
    $('#obras').append(card); renumera(); total();
    return card;
  }
  const renumera = () => $$('.obra .num').forEach((s, i) => { s.textContent = `Obra ${i + 1}`; });
  const lerObras = () => $$('.obra').map((o) => { const r = {}; o.querySelectorAll('input').forEach((i) => { r[i.dataset.k] = i.value.trim(); }); return r; });
  const total = () => { $('#total').textContent = brl(lerObras().reduce((a, o) => a + (Number(o.valor) || 0), 0)); };
  $('#add-obra').addEventListener('click', () => addObra());
  addObra();

  /* ----- Campos extras definidos pela seguradora ----- */
  async function carregaExtras() {
    let campos = [];
    try { campos = (await api('/api/config?publico=1')).campos || []; } catch { /* o formulário continua funcionando sem os extras */ }
    $('#extras-card').hidden = !campos.length;
    $('#extras').replaceChildren(...campos.map((c) => {
      const id = 'x-' + c.id;
      const base = { id, 'data-extra': c.id, required: c.obrig };
      let ctl;
      if (c.tipo === 'textarea') ctl = h('textarea', { ...base, maxlength: 2000 });
      else if (c.tipo === 'select') ctl = h('select', base, h('option', { value: '' }, 'Selecione…'), (c.opcoes || []).map((o) => h('option', { value: o }, o)));
      else if (c.tipo === 'date') ctl = h('input', { ...base, type: 'date' });
      else if (c.tipo === 'number') ctl = h('input', { ...base, type: 'text', inputmode: 'decimal', maxlength: 40 });
      else ctl = h('input', { ...base, maxlength: 200 });
      return h('div', { class: 'campo' + (c.tipo === 'textarea' ? ' full' : ''), 'data-campo': 'extra_' + c.id },
        h('label', { for: id }, c.rotulo, c.obrig ? h('span', { class: 'obrig' }, ' *') : null), ctl);
    }));
  }
  carregaExtras();
  const lerExtras = () => Object.fromEntries($$('[data-extra]').map((el) => [el.dataset.extra, el.value.trim()]));

  function limpaForm() {
    $('#f').reset(); $('#obras').innerHTML = ''; addObra();
    $$('.auto').forEach((x) => x.classList.remove('auto'));
    $('#segurado').value = u.nome || ''; $('#email').value = u.email || '';
    mostraStatus($('#msg'), ''); mostraStatus($('#imp-msg'), '');
  }

  /* ----- Envio ----- */
  const limpaErros = () => { $$('.campo.erro').forEach((c) => { c.classList.remove('erro'); c.querySelector('.msg-campo')?.remove(); }); $$('.obra.erro').forEach((o) => o.classList.remove('erro')); $('#obras-erro').textContent = ''; };
  function marcaErros(erros = {}) {
    let primeiro = null;
    for (const [k, msg] of Object.entries(erros)) {
      if (k.startsWith('obra_')) { const o = $$('.obra')[Number(k.slice(5))]; if (o) { o.classList.add('erro'); primeiro ??= o; } $('#obras-erro').textContent = msg; continue; }
      if (k === 'obras') { $('#obras-erro').textContent = msg; continue; }
      const c = $(`[data-campo="${k}"]`); if (!c) continue;
      c.classList.add('erro'); c.append(h('span', { class: 'msg-campo' }, msg)); primeiro ??= c;
    }
    primeiro?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); limpaErros();
    const f = Object.fromEntries(new FormData($('#f')));
    const btn = $('#enviar'); btn.disabled = true; mostraStatus($('#msg'), 'Enviando…');
    try {
      const r = await api('/api/requests', { method: 'POST', json: { ...f, obras: lerObras(), extras: lerExtras() } });
      $('#proto').textContent = r.protocolo;
      $('#conf-email').textContent = `Enviamos uma confirmação para ${f.email}, caso o serviço de e-mail esteja ativo. Você também acompanha por aqui, em "Minhas solicitações".`;
      $('#bloco-form').hidden = true; $('#confirmacao').hidden = false; mostraStatus($('#msg'), ''); window.scrollTo(0, 0);
    } catch (err) {
      mostraStatus($('#msg'), err.message, 'erro');
      if (err.erros) marcaErros(err.erros);
      if (err.status === 401) setTimeout(() => location.reload(), 1500);
    } finally { btn.disabled = false; }
  });

  /* ----- Minhas solicitações ----- */
  async function carregaLista() {
    const box = $('#lista'); box.replaceChildren(h('p', { class: 'vazio' }, 'Carregando…'));
    try {
      const { solicitacoes } = await api('/api/requests');
      if (!solicitacoes.length) { box.replaceChildren(h('p', { class: 'vazio' }, 'Você ainda não enviou nenhuma solicitação.')); return; }
      box.replaceChildren(...solicitacoes.map((s) => h('div', { class: 'item' },
        h('div', {}, h('div', { class: 'nome' }, `Protocolo ${s.protocolo}`),
          h('div', { class: 'meta' }, `${dataBR(s.criado_em)} · ${s.n_obras} obra(s) · ${brl(s.valor_total)}`),
          s.status === 'recusado' ? h('div', { class: 'meta' }, 'Não foi possível emitir. Fale com a Foco Art Seguros para ajustar os dados.') : null),
        h('div', { class: 'lado' },
          h('span', { class: `tag ${s.status}` }, s.status),
          s.status === 'emitido' ? h('button', { type: 'button', class: 'btn mini', onclick: (e) => baixaPdf(s.id, s.protocolo, e.currentTarget, (t, tipo) => mostraStatus($('#lista-msg'), t, tipo)) }, 'Baixar PDF') : null))));
    } catch (err) { box.replaceChildren(h('p', { class: 'aviso erro' }, err.message)); }
  }

  /* ----- Importar arquivo (IA preenche o formulário) ----- */
  const soltar = $('#soltar'), entrada = $('#arquivo');
  const msgImp = (t, tipo) => mostraStatus($('#imp-msg'), t, tipo);
  soltar.addEventListener('click', () => entrada.click());
  soltar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrada.click(); } });
  entrada.addEventListener('change', () => { if (entrada.files[0]) importar(entrada.files[0]); entrada.value = ''; });
  soltar.addEventListener('dragover', (e) => { e.preventDefault(); soltar.classList.add('sobre'); });
  soltar.addEventListener('dragleave', () => soltar.classList.remove('sobre'));
  soltar.addEventListener('drop', (e) => { e.preventDefault(); soltar.classList.remove('sobre'); if (e.dataTransfer.files[0]) importar(e.dataTransfer.files[0]); });

  async function importar(arq) {
    const ext = (arq.name.split('.').pop() || '').toLowerCase();
    if (!EXT_OK.includes(ext)) return msgImp('Formato não suportado. Use planilha (.xlsx, .csv), Word (.docx), PDF, texto ou imagem.', 'erro');
    let corpo = arq;
    try {
      // Fotos grandes são reduzidas aqui mesmo (o limite de envio da Vercel é ~4,5 MB).
      if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) && arq.size > 1.5 * 1024 * 1024) {
        const url = await reduzImagem(arq, 2000, { alvoBytes: 3 * 1024 * 1024, formatoPreferido: 'image/jpeg' });
        corpo = await (await fetch(url)).blob();
        arq = { name: arq.name.replace(/\.\w+$/, '.jpg') };
      }
    } catch (err) { return msgImp(err.message, 'erro'); }
    if (corpo.size > MAX_ARQUIVO) return msgImp('Arquivo muito grande (máximo 4 MB). Envie só as páginas com os dados.', 'erro');
    msgImp('Claude está lendo o arquivo e preenchendo o formulário…');
    try {
      const { dados } = await api('/api/import', { method: 'POST', raw: corpo, headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(arq.name) } });
      preencher(dados);
    } catch (err) { msgImp(err.message, 'erro'); }
  }

  const marca = (el) => { el.classList.add('auto'); el.addEventListener('input', () => el.classList.remove('auto'), { once: true }); };
  function preencher(d) {
    let n = 0;
    for (const k of ['segurado', 'doc', 'endereco', 'email', 'tel', 'apolice', 'ini', 'fim', 'local', 'benef', 'obs']) {
      const v = (d[k] || '').trim(); if (!v) continue;
      const el = $('#' + k); if (!el) continue; el.value = v; marca(el); n++;
    }
    if (d.finalidade) { $('#finalidade').value = d.finalidade; marca($('#finalidade')); n++; }
    if (d.obras && d.obras.length) {
      $('#obras').innerHTML = '';
      d.obras.forEach((o) => { const c = addObra(o); c.querySelectorAll('input').forEach((i) => { if (i.value) marca(i); }); });
    }
    const falta = $$('#f [required]').filter((i) => !String(i.value).trim()).length;
    msgImp(`Preenchi ${n} campo(s) e ${d.obras?.length || 0} obra(s), destacados em dourado. ${falta ? falta + ' campo(s) obrigatório(s) ainda vazio(s). ' : ''}Revise tudo antes de enviar.`, 'ok');
    $('#f').scrollIntoView({ behavior: 'smooth' });
  }

  $('#modelo').addEventListener('click', () => {
    const csv = 'campo,valor\nsegurado,\ndoc,\nendereco,\nemail,\ntel,\napolice,\nfinalidade,Exposição\ninicio_vigencia,2026-01-01\nfim_vigencia,2026-12-31\nlocal,\nbeneficiario,\nobservacoes,\n\ntitulo,artista,ano,tecnica,dimensoes,valor\n';
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: 'modelo-solicitacao.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
}
