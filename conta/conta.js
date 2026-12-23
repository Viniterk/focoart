// Conta única do site Foco Art Seguros: ícone no topo, janela de login, menu da conta e Portal do Cliente.
// Usa a mesma conta (e o mesmo cookie de sessão) em todas as páginas: entrou em uma, está em todas.
// Todo texto vindo do servidor entra via textContent (helper h), nunca innerHTML.
import { h, api, brl, dataBR, baixaPdf } from '/certificados/assets/common.js';
import { montaBotaoGoogle } from './google.js';

const slot = document.getElementById('conta-slot');
const portal = document.getElementById('portal-conta');
const dentroDeCertificados = location.pathname.startsWith('/certificados');
let usuario = null;
let botao = null;
let menu = null;

/* ---------- Ícone / iniciais ---------- */
function iconeUsuario() {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '8'); c.setAttribute('r', '4');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4 20c0-4 3.6-6 8-6s8 2 8 6');
  s.append(c, p);
  return s;
}
function iniciais(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

/* ---------- Botão no canto superior direito ---------- */
function desenhaConta() {
  if (!slot) return;
  slot.replaceChildren();
  menu = null;
  botao = h('button', {
    type: 'button', class: 'fa-conta-btn' + (usuario ? ' logado' : ''),
    'aria-label': usuario ? `Minha conta: ${usuario.nome}` : 'Entrar ou criar conta',
    'aria-haspopup': usuario ? 'menu' : 'dialog', 'aria-expanded': 'false',
    onclick: () => (usuario ? alternaMenu() : abreModal('entrar'))
  }, usuario ? iniciais(usuario.nome) : iconeUsuario());
  slot.append(botao);

  if (usuario) {
    const ehSeguradora = usuario.papel === 'seguradora';
    menu = h('div', { class: 'fa-menu', role: 'menu', hidden: true },
      h('div', { class: 'quem-box' },
        h('div', { class: 'quem-nome' }, usuario.nome),
        h('div', { class: 'quem-email' }, usuario.email),
        h('span', { class: 'quem-papel' }, ehSeguradora ? 'Seguradora' : 'Cliente')),
      ehSeguradora
        ? h('a', { href: '/certificados/seguradora/', role: 'menuitem' }, 'Área da seguradora')
        : [
          h('a', { href: '/certificados/', role: 'menuitem' }, 'Solicitar certificado'),
          h('a', { href: '/certificados/#minhas', role: 'menuitem' }, 'Meus certificados'),
          h('a', { href: '/#portal', role: 'menuitem' }, 'Portal do cliente')
        ],
      h('div', { class: 'sep' }),
      h('button', { type: 'button', role: 'menuitem', onclick: sair }, 'Sair'));
    slot.append(menu);
  }
}
function alternaMenu(forcaFechar = false) {
  if (!menu) return;
  const abrir = forcaFechar ? false : menu.hidden;
  menu.hidden = !abrir;
  botao.setAttribute('aria-expanded', String(abrir));
}
document.addEventListener('click', (e) => { if (menu && !menu.hidden && slot && !slot.contains(e.target)) alternaMenu(true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { alternaMenu(true); fechaModal(); } });

async function sair() {
  try { await api('/api/auth?action=logout', { method: 'POST', json: {} }); } catch { /* segue mesmo assim */ }
  location.reload();
}

/* ---------- Janela de entrar / criar conta ---------- */
let overlay = null;
let quemAbriu = null;
function fechaModal() {
  if (!overlay) return;
  overlay.remove(); overlay = null;
  document.body.style.overflow = '';
  if (quemAbriu && quemAbriu.focus) quemAbriu.focus();
}
function abreModal(aba = 'entrar') {
  if (overlay) return;
  quemAbriu = document.activeElement;
  const msg = h('p', { class: 'fa-msg', role: 'alert' });
  const campo = (id, rotulo, props) => h('div', { class: 'fa-campo' }, h('label', { for: id }, rotulo), h('input', { id, required: true, ...props }));

  const fEntrar = h('form', { novalidate: true },
    campo('fa-e-email', 'E-mail', { type: 'email', autocomplete: 'email' }),
    campo('fa-e-senha', 'Senha', { type: 'password', autocomplete: 'current-password' }),
    h('button', { class: 'fa-enviar', type: 'submit' }, 'Entrar'));
  const fCriar = h('form', { novalidate: true, hidden: true },
    campo('fa-c-convite', 'Código de convite (peça à Foco Art)', { autocomplete: 'off', maxlength: 20, placeholder: 'XXXX-XXXX', autocapitalize: 'characters' }),
    campo('fa-c-nome', 'Nome completo ou razão social', { autocomplete: 'name', maxlength: 150 }),
    campo('fa-c-email', 'E-mail', { type: 'email', autocomplete: 'email' }),
    campo('fa-c-senha', 'Senha (mínimo 8 caracteres)', { type: 'password', autocomplete: 'new-password', minlength: 8 }),
    h('button', { class: 'fa-enviar', type: 'submit' }, 'Criar conta'));

  const abas = { entrar: h('button', { type: 'button', class: 'ativa' }, 'Entrar'), criar: h('button', { type: 'button' }, 'Criar conta') };
  const mostra = (qual) => {
    abas.entrar.classList.toggle('ativa', qual === 'entrar'); abas.criar.classList.toggle('ativa', qual === 'criar');
    fEntrar.hidden = qual !== 'entrar'; fCriar.hidden = qual !== 'criar';
    msg.textContent = ''; msg.className = 'fa-msg';
    (qual === 'entrar' ? fEntrar : fCriar).querySelector('input').focus();
  };
  abas.entrar.addEventListener('click', () => mostra('entrar'));
  abas.criar.addEventListener('click', () => mostra('criar'));

  const enviar = (form, acao, dados) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = form.querySelector('.fa-enviar'); b.disabled = true; msg.className = 'fa-msg'; msg.textContent = 'Aguarde…';
    try {
      const r = await api(`/api/auth?action=${acao}`, { method: 'POST', json: dados() });
      usuario = r.usuario;
      if (dentroDeCertificados) { location.reload(); return; } // essas páginas decidem o que mostrar ao carregar
      quemAbriu = null; fechaModal(); desenhaConta(); renderPortal();
    } catch (err) { msg.className = 'fa-msg erro'; msg.textContent = err.message; b.disabled = false; }
  });
  enviar(fEntrar, 'login', () => ({ email: fEntrar.querySelector('#fa-e-email').value, senha: fEntrar.querySelector('#fa-e-senha').value }));
  enviar(fCriar, 'register', () => ({ convite: fCriar.querySelector('#fa-c-convite').value, nome: fCriar.querySelector('#fa-c-nome').value, email: fCriar.querySelector('#fa-c-email').value, senha: fCriar.querySelector('#fa-c-senha').value }));

  // "Continuar com o Google": o servidor só mostra se estiver configurado (GOOGLE_CLIENT_ID).
  const gSlot = h('div', { class: 'fa-google', hidden: true }, h('div', { class: 'fa-google-btn' }), h('div', { class: 'fa-ou' }, h('span', {}, 'ou com e-mail')));

  const dialogo = h('div', { class: 'fa-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fa-titulo' },
    h('button', { type: 'button', class: 'fa-fechar', 'aria-label': 'Fechar', onclick: fechaModal }, '×'),
    h('h2', { id: 'fa-titulo' }, 'Sua ', h('em', {}, 'conta')),
    h('p', { class: 'sub' }, 'Uma conta só para o site: solicite certificados de seguro e acompanhe tudo em um só lugar.'),
    gSlot,
    h('div', { class: 'fa-abas' }, abas.entrar, abas.criar),
    fEntrar, fCriar, msg,
    h('p', { class: 'fa-nota' }, 'Seus dados pessoais e financeiros são usados apenas para a emissão do certificado, conforme a LGPD.'));
  overlay = h('div', { class: 'fa-overlay', onclick: (e) => { if (e.target === overlay) fechaModal(); } }, dialogo);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';
  mostra(aba);
  montaBotaoGoogle(gSlot, {
    convite: () => fCriar.querySelector('#fa-c-convite').value,
    onUsuario: (u) => {
      usuario = u;
      if (dentroDeCertificados) { location.reload(); return; }
      quemAbriu = null; fechaModal(); desenhaConta(); renderPortal();
    },
    onErro: (m) => { msg.className = 'fa-msg erro'; msg.textContent = m; }
  });
}

// Qualquer elemento com data-abrir-conta="entrar|criar" abre a janela.
document.addEventListener('click', (e) => {
  const gatilho = e.target.closest && e.target.closest('[data-abrir-conta]');
  if (gatilho) { e.preventDefault(); abreModal(gatilho.dataset.abrirConta === 'criar' ? 'criar' : 'entrar'); }
});

/* ---------- Portal do Cliente (seção da home) ---------- */
const ROTULO = { pendente: 'Em análise', emitido: 'Emitido', recusado: 'Recusado' };

async function renderPortal() {
  if (!portal) return;
  portal.replaceChildren();

  if (!usuario) {
    portal.append(h('div', { class: 'fa-portal-card' },
      h('h3', {}, 'Acesso ao ', h('em', {}, 'Portal')),
      h('p', { class: 'sub' }, 'Entre com a sua conta para solicitar certificados de seguro e acompanhar o andamento. Ainda não tem conta? Peça um código de convite à Foco Art e crie a sua: é a mesma conta para todo o site.'),
      h('div', { class: 'fa-portal-acoes' },
        h('button', { type: 'button', class: 'fa-btn cheio', 'data-abrir-conta': 'entrar' }, 'Entrar'),
        h('button', { type: 'button', class: 'fa-btn', 'data-abrir-conta': 'criar' }, 'Criar conta'))));
    return;
  }

  portal.append(h('div', { class: 'fa-portal-card' }, h('p', { class: 'sub' }, 'Carregando…')));
  let lista = []; let falhou = false;
  try { lista = (await api('/api/requests')).solicitacoes || []; } catch { falhou = true; }
  if (!usuario) return; // saiu enquanto carregava

  const ehSeguradora = usuario.papel === 'seguradora';
  const n = (st) => lista.filter((x) => x.status === st).length;
  const primeiroNome = String(usuario.nome || '').trim().split(/\s+/)[0] || usuario.nome;
  const status = h('p', { class: 'fa-status', role: 'status' });
  const setStatus = (t, tipo = '') => { status.textContent = t || ''; status.className = 'fa-status' + (tipo ? ' ' + tipo : ''); };

  const cartao = h('div', { class: 'fa-portal-card' },
    h('h3', {}, 'Olá, ', h('em', {}, primeiroNome)),
    h('p', { class: 'sub' }, ehSeguradora
      ? 'Você está logado como seguradora. Confira e emita as solicitações no painel.'
      : 'Solicite certificados de seguro das suas obras de arte e acompanhe o andamento por aqui.'));

  if (falhou) {
    cartao.append(h('p', { class: 'fa-vazio' }, 'Não foi possível carregar suas solicitações agora. Tente atualizar a página.'));
  } else {
    cartao.append(h('div', { class: 'fa-stats' },
      h('div', {}, h('div', { class: 'rot' }, ehSeguradora ? 'Total' : 'Solicitações'), h('div', { class: 'val' }, String(lista.length))),
      h('div', {}, h('div', { class: 'rot' }, ehSeguradora ? 'Aguardando' : 'Em análise'), h('div', { class: 'val' }, String(n('pendente')))),
      h('div', {}, h('div', { class: 'rot' }, 'Emitidos'), h('div', { class: 'val' }, String(n('emitido'))))));

    if (!ehSeguradora) {
      cartao.append(h('p', { class: 'fa-lista-tit' }, 'Últimas solicitações'));
      if (!lista.length) cartao.append(h('p', { class: 'fa-vazio' }, 'Você ainda não fez nenhuma solicitação.'));
      for (const s of lista.slice(0, 5)) {
        const dir = h('div', { class: 'dir' }, h('span', { class: 'fa-chip ' + s.status }, ROTULO[s.status] || s.status));
        if (s.status === 'emitido') {
          const b = h('button', { type: 'button', class: 'fa-btn' }, 'Baixar PDF');
          b.addEventListener('click', () => baixaPdf(s.id, s.protocolo, b, setStatus));
          dir.append(b);
        }
        cartao.append(h('div', { class: 'fa-item' },
          h('div', {}, h('div', { class: 'prot' }, `Protocolo ${s.protocolo}`), h('div', { class: 'meta' }, `${dataBR(s.criado_em)} · ${s.n_obras} obra(s) · ${brl(s.valor_total)}`)),
          dir));
      }
      cartao.append(status);
    }
  }

  cartao.append(h('div', { class: 'fa-portal-acoes' },
    ehSeguradora
      ? h('a', { class: 'fa-btn cheio', href: '/certificados/seguradora/' }, 'Abrir área da seguradora')
      : [h('a', { class: 'fa-btn cheio', href: '/certificados/' }, 'Solicitar certificado'),
         h('a', { class: 'fa-btn', href: '/certificados/#minhas' }, 'Ver todas as solicitações')]));
  portal.replaceChildren(cartao);
}

/* ---------- Início ---------- */
try { usuario = (await api('/api/auth?action=me')).usuario; } catch { usuario = null; }
desenhaConta();
renderPortal();

// Página /certificados/ (login embutido na própria página): botão do Google no espaço reservado.
const gPagina = document.getElementById('google-slot');
if (gPagina && !usuario) {
  const gMsg = document.getElementById('google-msg');
  montaBotaoGoogle(gPagina, {
    convite: () => document.getElementById('c-convite')?.value || '',
    onUsuario: () => location.reload(),
    onErro: (m) => { if (gMsg) { gMsg.textContent = m; gMsg.className = 'status-linha erro'; } }
  });
}
