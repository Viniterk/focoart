// Botão "Continuar com o Google" (Google Identity Services). Só aparece se o servidor tiver GOOGLE_CLIENT_ID.
// O navegador recebe um token da Google e o envia ao nosso servidor, que o VERIFICA antes de criar a sessão.
import { api, h } from '/certificados/assets/common.js';

let cfgP = null;
let gisP = null;
let iniciado = false;
let aoReceber = null; // callback da janela/aba que está aberta no momento

// Primeiro acesso: o servidor pede o código de convite; o campo aparece logo abaixo do botão do Google.
function pedeCodigo(container, mensagem, confirmar) {
  container.querySelector('.fa-convite')?.remove();
  const id = 'fa-convite-google';
  const campo = h('input', { id, maxlength: 20, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX', required: true });
  const botao = h('button', { type: 'submit' }, 'Criar conta');
  const form = h('form', { class: 'fa-convite', novalidate: true },
    h('p', { role: 'alert' }, mensagem), h('label', { for: id }, 'Código de convite'), h('div', {}, campo, botao));
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); botao.disabled = true;
    await confirmar(campo.value);
    botao.disabled = false;
  });
  container.querySelector('.fa-google-btn').after(form);
  campo.focus();
}

const configGoogle = () => (cfgP ??= api('/api/auth?action=config').then((r) => r.google || null).catch(() => null));

function carregaGis() {
  return (gisP ??= new Promise((ok, falha) => {
    if (window.google?.accounts?.id) return ok();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.defer = true;
    s.onload = () => ok();
    s.onerror = () => { gisP = null; falha(new Error('gis')); };
    document.head.append(s);
  }));
}

// container: elemento (começa com [hidden]) onde o botão aparece. Devolve true se o botão foi mostrado.
export async function montaBotaoGoogle(container, { onUsuario, onErro, convite = () => '' }) {
  const clientId = await configGoogle();
  if (!clientId) return false;
  try { await carregaGis(); } catch { return false; } // bloqueador de anúncios/sem internet: segue só com e-mail e senha
  const gid = window.google?.accounts?.id;
  if (!gid) return false;

  aoReceber = async (resp) => {
    const tenta = async (codigo) => {
      try {
        const r = await api('/api/auth?action=google', { method: 'POST', json: { credential: resp && resp.credential, convite: codigo } });
        onUsuario(r.usuario);
      } catch (e) {
        if (e.precisaConvite) pedeCodigo(container, e.message, tenta);
        else { container.querySelector('.fa-convite')?.remove(); onErro(e.message || 'Não foi possível entrar com o Google.'); }
      }
    };
    await tenta(convite());
  };
  if (!iniciado) {
    gid.initialize({ client_id: clientId, ux_mode: 'popup', auto_select: false, itp_support: true, callback: (resp) => aoReceber && aoReceber(resp) });
    iniciado = true;
  }
  const alvo = container.querySelector('.fa-google-btn') || container;
  container.hidden = false;
  const largura = Math.max(200, Math.min(360, Math.floor(alvo.getBoundingClientRect().width) || 300));
  gid.renderButton(alvo, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', locale: 'pt-BR', width: largura });
  return true;
}
