// Utilitários compartilhados. Texto vindo do servidor/usuário NUNCA entra via innerHTML: sempre textContent.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Cria elementos de forma segura: h('div', {class:'x', onclick: fn}, 'texto', outroNo)
export function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : document.createTextNode(String(f)));
  return e;
}

export const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataBR = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
export const dataHoraBR = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

// Chamada à API. Lança Error com .status e .erros (erros por campo) quando falha.
export async function api(caminho, { method = 'GET', json, raw, headers = {} } = {}) {
  const init = { method, credentials: 'same-origin', headers: { ...headers } };
  if (json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(json); }
  if (raw !== undefined) init.body = raw;
  let r;
  try { r = await fetch(caminho, init); } catch { throw Object.assign(new Error('Sem conexão. Verifique sua internet e tente de novo.'), { status: 0 }); }
  let corpo = null;
  try { corpo = await r.json(); } catch { /* resposta sem JSON */ }
  if (!r.ok) throw Object.assign(new Error((corpo && corpo.erro) || 'Algo deu errado. Tente novamente.'), { status: r.status, erros: corpo && corpo.erros, precisaConvite: Boolean(corpo && corpo.precisaConvite) });
  return corpo;
}

export async function usuarioLogado() {
  try { return (await api('/api/auth?action=me')).usuario; } catch { return null; }
}

export async function sair() {
  try { await api('/api/auth?action=logout', { method: 'POST', json: {} }); } catch { /* segue */ }
  location.reload();
}

export function mostraStatus(el, texto, tipo = '') {
  el.textContent = texto || '';
  el.className = 'status-linha' + (tipo ? ' ' + tipo : '');
}

// Reduz imagens no navegador (logo, assinatura, fotos de documentos) e devolve data URL.
export function reduzImagem(arquivo, maxLado, { alvoBytes = 420000, formatoPreferido = 'image/png' } = {}) {
  return new Promise((ok, falha) => {
    const fr = new FileReader();
    fr.onerror = () => falha(new Error('Não foi possível ler a imagem.'));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => falha(new Error('Arquivo de imagem inválido.'));
      im.onload = () => {
        let escala = Math.min(1, maxLado / Math.max(im.width, im.height));
        for (let i = 0; i < 6; i++) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * escala));
          c.height = Math.max(1, Math.round(im.height * escala));
          const x = c.getContext('2d');
          if (formatoPreferido === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
          x.drawImage(im, 0, 0, c.width, c.height);
          let url = c.toDataURL(formatoPreferido, 0.85);
          if (url.length > alvoBytes && formatoPreferido === 'image/png') {
            const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height;
            const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, c.width, c.height); x2.drawImage(c, 0, 0);
            url = c2.toDataURL('image/jpeg', 0.85);
          }
          if (url.length <= alvoBytes) return ok(url);
          escala *= 0.75;
        }
        falha(new Error('Imagem grande demais. Use uma imagem menor.'));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(arquivo);
  });
}

// Barra superior: mostra o nome e o botão Sair.
export function montaTopo(usuario) {
  const quem = $('#quem'); const btn = $('#sair');
  if (usuario) {
    if (quem) quem.textContent = usuario.nome;
    if (btn) { btn.hidden = false; btn.addEventListener('click', sair); }
  }
}

// Baixa o PDF do certificado (gerado no servidor, leva alguns segundos) mostrando o andamento.
export async function baixaPdf(id, protocolo, botao, onStatus = () => {}) {
  const rotulo = botao.textContent; botao.disabled = true; botao.textContent = 'Gerando PDF…'; onStatus('Gerando o PDF, aguarde alguns segundos…');
  try {
    const r = await fetch(`/api/certificate?id=${encodeURIComponent(id)}&format=pdf`, { credentials: 'same-origin' });
    if (!r.ok) { let m = 'Não foi possível gerar o PDF agora.'; try { m = (await r.json()).erro || m; } catch { /* sem JSON */ } throw new Error(m); }
    const url = URL.createObjectURL(await r.blob());
    const a = h('a', { href: url, download: `Certificado-${protocolo}.pdf` }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    onStatus('PDF pronto.', 'ok');
  } catch (err) { onStatus(err.message, 'erro'); }
  finally { botao.disabled = false; botao.textContent = rotulo; }
}
