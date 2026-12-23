import { $, $$, h, api, brl, dataBR, dataHoraBR, usuarioLogado, montaTopo, mostraStatus, reduzImagem, baixaPdf } from './common.js';

const usuario = await usuarioLogado();
$('#carregando').hidden = true;
montaTopo(usuario);
if (!usuario) iniciaLogin();
else if (usuario.papel !== 'seguradora') $('#v-negado').hidden = false;
else iniciaApp(usuario);

function iniciaLogin() {
  $('#v-login').hidden = false;
  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault(); mostraStatus($('#login-msg'), 'Aguarde…');
    try { await api('/api/auth?action=login', { method: 'POST', json: { email: $('#l-email').value, senha: $('#l-senha').value } }); location.reload(); }
    catch (err) { mostraStatus($('#login-msg'), err.message, 'erro'); }
  });
}

const fmtExtra = (x) => {
  if (x.tipo === 'date') return x.valor.split('-').reverse().join('/');
  if (x.tipo === 'number') { const n = Number(x.valor); return Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 6 }) : x.valor; }
  return x.valor;
};

function iniciaApp(eu) {
  $('#v-app').hidden = false;
  let cfg = {}, campos = [], pronto = false, atual = null, sigDesenhada = false, sigDados = '', logoDados = '';

  const aba = (n) => {
    $$('[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === n));
    $('#p-lista').hidden = n !== 'lista'; $('#p-config').hidden = n !== 'config'; $('#p-convites').hidden = n !== 'convites';
    if (n === 'convites') carregaConvites();
    if (n === 'lista') { fechaDetalhe(); carregaLista(); }
  };
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => aba(b.dataset.aba)));
  $('#ir-config').addEventListener('click', (e) => { e.preventDefault(); aba('config'); });

  /* ---------- Configuração ---------- */
  async function carregaConfig() {
    const r = await api('/api/config');
    cfg = r.config; pronto = r.prontoParaEmitir; $('#alerta-cfg').hidden = pronto;
    $('#c-nome').value = cfg.nome; $('#c-reg').value = cfg.reg; $('#c-end').value = cfg.end;
    $('#c-signome').value = cfg.sigNome; $('#c-sigcargo').value = cfg.sigCargo; $('#c-cob').value = cfg.cob; $('#c-rod').value = cfg.rod;
    logoDados = cfg.logo || ''; sigDados = cfg.assinatura || ''; mostraImagens();
    campos = (cfg.campos || []).map((c) => ({ ...c, opcoes: (c.opcoes || []).join(', ') })); desenhaCampos();
  }

  /* ---------- Campos extras do formulário ---------- */
  const TIPOS = [['text', 'Texto curto'], ['textarea', 'Texto longo'], ['number', 'Número'], ['date', 'Data'], ['select', 'Lista de opções']];
  const MAX_CAMPOS = 20;
  function desenhaCampos() {
    const box = $('#campos-lista');
    $('#add-campo').disabled = campos.length >= MAX_CAMPOS;
    $('#campos-aviso').textContent = campos.length >= MAX_CAMPOS ? `Limite de ${MAX_CAMPOS} campos.` : '';
    if (!campos.length) { box.replaceChildren(h('p', { class: 'dica' }, 'Nenhum campo extra ainda. O formulário do cliente usa só os campos padrão.')); return; }
    box.replaceChildren(...campos.map((c, i) => {
      const mover = (d) => { const j = i + d; if (j < 0 || j >= campos.length) return; [campos[i], campos[j]] = [campos[j], campos[i]]; desenhaCampos(); };
      const marca = (rotulo, chave) => h('label', { class: 'marca' },
        h('input', { type: 'checkbox', checked: c[chave] === true, onchange: (e) => { c[chave] = e.target.checked; } }), rotulo);
      return h('div', { class: 'cx' },
        h('div', { class: 'cab' }, h('span', { class: 'num' }, `Campo ${i + 1}`),
          h('div', { class: 'acoes' },
            h('button', { type: 'button', class: 'btn fantasma mini icone', 'aria-label': 'Subir campo', disabled: i === 0, onclick: () => mover(-1) }, '↑'),
            h('button', { type: 'button', class: 'btn fantasma mini icone', 'aria-label': 'Descer campo', disabled: i === campos.length - 1, onclick: () => mover(1) }, '↓'),
            h('button', { type: 'button', class: 'btn perigo mini', onclick: () => { campos.splice(i, 1); desenhaCampos(); } }, 'Remover'))),
        h('div', { class: 'grid' },
          h('div', { class: 'campo' }, h('label', {}, 'Nome do campo'),
            h('input', { maxlength: 80, value: c.rotulo || '', placeholder: 'Ex.: Nº do contrato', oninput: (e) => { c.rotulo = e.target.value; } })),
          h('div', { class: 'campo' }, h('label', {}, 'Tipo'),
            h('select', { onchange: (e) => { c.tipo = e.target.value; desenhaCampos(); } },
              TIPOS.map(([v, t]) => h('option', { value: v, selected: c.tipo === v }, t))))),
        c.tipo === 'select' ? h('div', { class: 'campo opcoes' }, h('label', {}, 'Opções da lista (separe por vírgula)'),
          h('input', { maxlength: 600, value: c.opcoes || '', placeholder: 'Ex.: Reserva técnica, Exposição, Cofre', oninput: (e) => { c.opcoes = e.target.value; } })) : null,
        h('div', { class: 'marcas' }, marca('Obrigatório para o cliente', 'obrig'), marca('Aparece no PDF do certificado', 'pdf')));
    }));
  }
  $('#add-campo').addEventListener('click', () => {
    if (campos.length >= MAX_CAMPOS) return;
    campos.push({ rotulo: '', tipo: 'text', obrig: false, pdf: true, opcoes: '' }); desenhaCampos();
    const ult = $$('#campos-lista .cx').at(-1); ult?.querySelector('input')?.focus();
  });
  function mostraImagens() {
    const l = $('#logo-prev'); l.hidden = !logoDados; if (logoDados) l.src = logoDados;
    const s = $('#sig-prev'); s.hidden = !sigDados; if (sigDados) s.src = sigDados; $('#sig-vazia').hidden = !!sigDados;
  }
  $('#logo-in').addEventListener('change', async (e) => {
    if (!e.target.files[0]) return;
    try { logoDados = await reduzImagem(e.target.files[0], 500); mostraImagens(); } catch (err) { mostraStatus($('#cfg-msg'), err.message, 'erro'); }
  });
  $('#logo-rm').addEventListener('click', () => { logoDados = ''; mostraImagens(); });
  $('#sig-in').addEventListener('change', async (e) => {
    if (!e.target.files[0]) return;
    try { sigDados = await reduzImagem(e.target.files[0], 600); sigDesenhada = false; limpaCanvas(); mostraImagens(); } catch (err) { mostraStatus($('#cfg-msg'), err.message, 'erro'); }
  });

  // Assinatura desenhada
  const cv = $('#sig'), cx = cv.getContext('2d'); let desenhando = false;
  cx.lineWidth = 5; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.strokeStyle = '#0f1c3c';
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  const limpaCanvas = () => cx.clearRect(0, 0, cv.width, cv.height);
  cv.addEventListener('pointerdown', (e) => { desenhando = true; sigDesenhada = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + .1, y + .1); cx.stroke(); });
  cv.addEventListener('pointermove', (e) => { if (!desenhando) return; const [x, y] = pos(e); cx.lineTo(x, y); cx.stroke(); });
  const fim = () => { desenhando = false; };
  cv.addEventListener('pointerup', fim); cv.addEventListener('pointercancel', fim);
  $('#sig-limpar').addEventListener('click', () => { limpaCanvas(); sigDesenhada = false; });

  $('#salvar-cfg').addEventListener('click', async () => {
    const btn = $('#salvar-cfg'); btn.disabled = true; mostraStatus($('#cfg-msg'), 'Salvando…');
    if (sigDesenhada) sigDados = cv.toDataURL('image/png');
    const corpo = { nome: $('#c-nome').value, reg: $('#c-reg').value, end: $('#c-end').value, sigNome: $('#c-signome').value, sigCargo: $('#c-sigcargo').value,
      cob: $('#c-cob').value, rod: $('#c-rod').value, logo: logoDados, assinatura: sigDados,
      campos: campos.map((c) => ({ id: c.id, rotulo: c.rotulo, tipo: c.tipo, obrig: c.obrig === true, pdf: c.pdf === true, opcoes: c.tipo === 'select' ? c.opcoes : '' })) };
    try {
      const r = await api('/api/config', { method: 'PUT', json: corpo });
      sigDesenhada = false; limpaCanvas(); await carregaConfig();
      mostraStatus($('#cfg-msg'), r.prontoParaEmitir ? 'Salvo ✔' : 'Salvo. Falta cadastrar o signatário e a assinatura para poder emitir.', r.prontoParaEmitir ? 'ok' : '');
    } catch (err) { mostraStatus($('#cfg-msg'), err.message + (err.erros ? ' ' + Object.values(err.erros).join(' ') : ''), 'erro'); }
    finally { btn.disabled = false; }
  });

  /* ---------- Lista ---------- */
  async function carregaLista() {
    const box = $('#lista'); box.replaceChildren(h('p', { class: 'vazio' }, 'Carregando…'));
    try {
      const f = $('#filtro').value;
      const { solicitacoes } = await api('/api/requests' + (f ? `?status=${f}` : ''));
      if (!solicitacoes.length) { box.replaceChildren(h('p', { class: 'vazio' }, 'Nenhuma solicitação nesta categoria.')); return; }
      box.replaceChildren(...solicitacoes.map((s) => {
        const abrir = () => abre(s.id);
        return h('div', { class: 'item clicavel', tabindex: '0', role: 'button', onclick: abrir, onkeydown: (e) => { if (e.key === 'Enter') abrir(); } },
          h('div', {}, h('div', { class: 'nome' }, s.segurado_nome),
            h('div', { class: 'meta' }, `${s.n_obras} obra(s) · ${brl(s.valor_total)} · Protocolo ${s.protocolo} · ${dataBR(s.criado_em)}`)),
          h('span', { class: `tag ${s.status}` }, s.status));
      }));
    } catch (err) { box.replaceChildren(h('p', { class: 'aviso erro' }, err.message)); }
  }
  $('#filtro').addEventListener('change', carregaLista);

  /* ---------- Detalhe + pré-visualização A4 ---------- */
  const msg = (t, tipo) => mostraStatus($('#det-msg'), t, tipo);
  function ajustaEscala() {
    const palco = $('#palco'), folha = $('#folha'), fr = $('#previa');
    const larg = palco.clientWidth - parseFloat(getComputedStyle(palco).paddingLeft) * 2;
    const k = Math.min(1, larg / 794);
    const alt = fr.dataset.alt ? Number(fr.dataset.alt) : 1123;
    fr.style.transform = `scale(${k})`; fr.style.height = alt + 'px';
    folha.style.width = 794 * k + 'px'; folha.style.height = alt * k + 'px';
  }
  $('#previa').addEventListener('load', () => {
    try { const d = $('#previa').contentDocument; $('#previa').dataset.alt = d.documentElement.scrollHeight; } catch { /* mantém altura padrão */ }
    ajustaEscala();
  });
  window.addEventListener('resize', ajustaEscala);

  function fechaPaineis() { $('#confirma-emitir').hidden = true; $('#confirma-recusar').hidden = true; }
  function fechaDetalhe() { atual = null; $('#det').hidden = true; $('#lista-wrap').hidden = false; fechaPaineis(); msg(''); }

  function pintaDetalhe() {
    const s = atual; if (!s) return;
    $('#emitir').hidden = s.status !== 'pendente'; $('#recusar').hidden = s.status !== 'pendente'; $('#reabrir').hidden = s.status !== 'recusado';
    $('#emitir').disabled = !pronto; $('#sem-config').hidden = pronto || s.status !== 'pendente';
    $('#pdf').textContent = s.status === 'emitido' ? 'Baixar PDF' : 'Baixar PDF (prévia)';
    const info = $('#det-info');
    if (s.status === 'emitido') info.textContent = `Emitido em ${dataHoraBR(s.emitido_em)} por ${s.emitido_por_nome}. Conteúdo travado.`;
    else if (s.status === 'recusado') info.textContent = `Recusado em ${dataHoraBR(s.recusado_em)}.${s.recusa_motivo ? ' Motivo: ' + s.recusa_motivo : ''}`;
    else info.textContent = `Protocolo ${s.protocolo} · enviado por ${s.segurado_nome} (${s.segurado_email}${s.segurado_tel ? ', ' + s.segurado_tel : ''}). Confira o certificado abaixo.`;
    const ex = (s.extras || []).filter((x) => x && x.valor);
    $('#det-extras').hidden = !ex.length;
    $('#det-extras-lista').replaceChildren(...ex.flatMap((x) => [h('dt', {}, x.rotulo),
      h('dd', {}, fmtExtra(x), h('span', { class: 'sub' }, x.pdf ? 'Aparece no PDF' : 'Só interno (não vai para o PDF)'))]));
    $('#previa').dataset.alt = '';
    $('#previa').src = `/api/certificate?id=${encodeURIComponent(s.id)}&t=${Date.now()}`;
  }
  async function abre(id) {
    try {
      const r = await api(`/api/requests?id=${encodeURIComponent(id)}`);
      atual = r.solicitacao; $('#lista-wrap').hidden = true; $('#det').hidden = false; fechaPaineis(); msg('');
      await carregaConfig(); pintaDetalhe(); window.scrollTo(0, 0);
    } catch (err) { mostraStatus($('#lista-msg'), err.message, 'erro'); }
  }
  $('#voltar').addEventListener('click', () => { fechaDetalhe(); carregaLista(); });

  async function decide(acao, corpo = {}) {
    msg('Aguarde…'); fechaPaineis();
    try {
      const r = await api(`/api/requests?id=${encodeURIComponent(atual.id)}&action=${acao}`, { method: 'POST', json: corpo });
      atual = r.solicitacao; pintaDetalhe();
      msg({ emitir: 'Certificado emitido. Baixe o PDF para enviar ao segurado.', recusar: 'Solicitação recusada.', reabrir: 'Solicitação reaberta.' }[acao], 'ok');
    } catch (err) { msg(err.message, 'erro'); }
  }
  $('#emitir').addEventListener('click', () => { $('#ce-nome').textContent = cfg.sigNome || ''; fechaPaineis(); $('#confirma-emitir').hidden = false; });
  $('#ce-nao').addEventListener('click', fechaPaineis);
  $('#ce-sim').addEventListener('click', () => decide('emitir'));
  $('#recusar').addEventListener('click', () => { fechaPaineis(); $('#motivo').value = ''; $('#confirma-recusar').hidden = false; });
  $('#cr-nao').addEventListener('click', fechaPaineis);
  $('#cr-sim').addEventListener('click', () => decide('recusar', { motivo: $('#motivo').value }));
  $('#reabrir').addEventListener('click', () => decide('reabrir'));
  $('#pdf').addEventListener('click', (e) => baixaPdf(atual.id, atual.protocolo, e.currentTarget, msg));

  /* ---------- Convites ---------- */
  const SITUACAO = { disponivel: 'Disponível', usado: 'Usado', expirado: 'Vencido', cancelado: 'Cancelado' };
  let codigoNovo = '';
  async function carregaConvites() {
    const box = $('#conv-lista');
    try {
      const { convites } = await api('/api/convites');
      if (!convites.length) { box.replaceChildren(h('p', { class: 'vazio' }, 'Nenhum código gerado ainda.')); return; }
      box.replaceChildren(...convites.map((c) => h('div', { class: 'item' },
        h('div', {}, h('div', { class: 'nome' }, c.nota || 'Sem anotação'),
          h('div', { class: 'meta' }, c.situacao === 'usado'
            ? `Usado em ${dataBR(c.usado_em)}${c.usado_email ? ' por ' + c.usado_email : ''}`
            : `Gerado em ${dataBR(c.criado_em)} · vale até ${dataHoraBR(c.expira_em)}`)),
        h('div', { class: 'lado' }, h('span', { class: `tag ${{ disponivel: 'emitido', usado: 'pendente' }[c.situacao] || 'recusado'}` }, SITUACAO[c.situacao]),
          c.situacao === 'disponivel' ? h('button', { type: 'button', class: 'btn perigo mini', onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await api('/api/convites?action=cancelar', { method: 'POST', json: { id: c.id } }); $('#conv-novo').hidden = true; }
            catch (err) { mostraStatus($('#conv-msg'), err.message, 'erro'); }
            carregaConvites();
          } }, 'Cancelar') : null))));
    } catch (err) { box.replaceChildren(h('p', { class: 'aviso erro' }, err.message)); }
  }
  $('#conv-gerar').addEventListener('click', async () => {
    const b = $('#conv-gerar'); b.disabled = true; mostraStatus($('#conv-msg'), 'Gerando…');
    try {
      const r = await api('/api/convites', { method: 'POST', json: { nota: $('#conv-nota').value } });
      codigoNovo = r.codigo; $('#conv-codigo').textContent = r.codigo; $('#conv-novo').hidden = false; $('#conv-nota').value = '';
      mostraStatus($('#conv-msg'), ''); carregaConvites();
    } catch (err) { mostraStatus($('#conv-msg'), err.message, 'erro'); }
    finally { b.disabled = false; }
  });
  const copia = async (texto) => {
    try { await navigator.clipboard.writeText(texto); mostraStatus($('#conv-msg'), 'Copiado ✔', 'ok'); }
    catch { mostraStatus($('#conv-msg'), 'Não consegui copiar. Selecione o código e copie manualmente.', 'erro'); }
  };
  $('#conv-copiar').addEventListener('click', () => copia(codigoNovo));
  $('#conv-copiar-link').addEventListener('click', () => copia(`${location.origin}/certificados/?convite=${codigoNovo}`));

  /* ---------- E-mail de acesso ---------- */
  $('#email-atual').textContent = eu.email;
  $('#f-email').addEventListener('submit', async (e) => {
    e.preventDefault();
    const novoEmail = $('#em-novo').value.trim().toLowerCase();
    if (novoEmail !== $('#em-repete').value.trim().toLowerCase()) return mostraStatus($('#em-msg'), 'Os dois e-mails não são iguais.', 'erro');
    mostraStatus($('#em-msg'), 'Aguarde…');
    try {
      const r = await api('/api/auth?action=trocar-email', { method: 'POST', json: { novoEmail, senha: $('#em-senha').value } });
      $('#email-atual').textContent = r.usuario.email; $('#f-email').reset();
      mostraStatus($('#em-msg'), `Pronto. No próximo login use ${r.usuario.email}.`, 'ok');
    } catch (err) { mostraStatus($('#em-msg'), err.message, 'erro'); }
  });

  carregaConfig().catch(() => {}); carregaLista();
}
