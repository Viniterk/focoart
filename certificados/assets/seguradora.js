import { $, $$, h, api, brl, dataBR, dataHoraBR, usuarioLogado, montaTopo, mostraStatus, reduzImagem, baixaPdf } from './common.js';

const usuario = await usuarioLogado();
$('#carregando').hidden = true;
montaTopo(usuario);
if (!usuario) iniciaLogin();
else if (usuario.papel !== 'seguradora') $('#v-negado').hidden = false;
else iniciaApp();

function iniciaLogin() {
  $('#v-login').hidden = false;
  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault(); mostraStatus($('#login-msg'), 'Aguarde…');
    try { await api('/api/auth?action=login', { method: 'POST', json: { email: $('#l-email').value, senha: $('#l-senha').value } }); location.reload(); }
    catch (err) { mostraStatus($('#login-msg'), err.message, 'erro'); }
  });
}

function iniciaApp() {
  $('#v-app').hidden = false;
  let cfg = {}, pronto = false, atual = null, sigDesenhada = false, sigDados = '', logoDados = '';

  const aba = (n) => {
    $$('[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === n));
    $('#p-lista').hidden = n !== 'lista'; $('#p-config').hidden = n !== 'config';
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
  }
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
      cob: $('#c-cob').value, rod: $('#c-rod').value, logo: logoDados, assinatura: sigDados };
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

  carregaConfig().catch(() => {}); carregaLista();
}
