import { esc, brl } from './certificate.js';

const SITE = () => (process.env.SITE_URL || 'https://www.focoartseguros.com.br').replace(/\/$/, '');

// Envio via Resend (https://resend.com). Se a chave não existir, simplesmente não envia.
// Falha de e-mail NUNCA derruba a solicitação: devolve false e segue.
export async function enviaEmail({ para, assunto, html, responderPara }) {
  const chave = process.env.RESEND_API_KEY;
  const de = process.env.MAIL_FROM;
  if (!chave || !de || !para || (Array.isArray(para) && !para.length)) return false;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: de, to: Array.isArray(para) ? para : [para], subject: assunto, html, ...(responderPara ? { reply_to: responderPara } : {}) })
    });
    // Só o código do erro no log (nunca endereços nem conteúdo).
    if (!r.ok) console.error('email_falhou', r.status);
    return r.ok;
  } catch {
    console.error('email_falhou', 'sem_resposta');
    return false;
  } finally {
    clearTimeout(t);
  }
}

const moldura = (titulo, corpo) => `<div style="font-family:Georgia,'Times New Roman',serif;max-width:560px;margin:0 auto;padding:28px;color:#1b2433">
<div style="border-bottom:3px double #b08d3c;padding-bottom:10px;margin-bottom:18px;font-size:20px;color:#1f3358">Foco Art <span style="font-weight:normal">Seguros</span></div>
<h2 style="font-size:19px;color:#1f3358;margin:0 0 12px">${esc(titulo)}</h2>${corpo}
<p style="font-size:12px;color:#6b7585;margin-top:26px">Mensagem automática. Seus dados são tratados conforme a LGPD, apenas para a emissão do certificado.</p></div>`;

export function emailConfirmacao(s, nObras) {
  return {
    assunto: `Solicitação ${s.protocolo} recebida`,
    html: moldura('Recebemos sua solicitação', `<p>Olá, ${esc(s.segurado_nome)}.</p>
<p>Sua solicitação de certificado de seguro de obras de arte foi registrada.</p>
<p style="font-size:18px"><strong>Protocolo: ${esc(s.protocolo)}</strong></p>
<p>${nObras} obra(s) · total ${esc(brl(s.valor_total))}</p>
<p>Nossa equipe vai conferir os dados e emitir o certificado. Você acompanha o status e baixa o PDF em
<a href="${SITE()}/certificados/">${SITE()}/certificados/</a>.</p>`)
  };
}

export function emailAvisoSeguradora(s, nObras) {
  return {
    assunto: `Nova solicitação de certificado ${s.protocolo}`,
    html: moldura('Nova solicitação de certificado', `<p><strong>Protocolo:</strong> ${esc(s.protocolo)}<br>
<strong>Segurado:</strong> ${esc(s.segurado_nome)}<br><strong>Obras:</strong> ${nObras} · <strong>Total:</strong> ${esc(brl(s.valor_total))}</p>
<p><a href="${SITE()}/certificados/seguradora/">Abrir a área da seguradora</a></p>`)
  };
}

export function emailDecisao(s, emitido, motivo) {
  return emitido
    ? { assunto: `Certificado ${s.protocolo} emitido`,
        html: moldura('Seu certificado foi emitido', `<p>Olá, ${esc(s.segurado_nome)}.</p>
<p>O certificado da solicitação <strong>${esc(s.protocolo)}</strong> foi emitido. Baixe o PDF em
<a href="${SITE()}/certificados/">${SITE()}/certificados/</a>.</p>`) }
    : { assunto: `Solicitação ${s.protocolo}: não foi possível emitir`,
        html: moldura('Solicitação não aprovada', `<p>Olá, ${esc(s.segurado_nome)}.</p>
<p>Não foi possível emitir o certificado da solicitação <strong>${esc(s.protocolo)}</strong>.</p>
${motivo ? `<p>Motivo informado: ${esc(motivo)}</p>` : ''}
<p>Entre em contato com a Foco Art Seguros para ajustar os dados e enviar uma nova solicitação.</p>`) };
}

export function emailCotacao(d) {
  const linha = (rotulo, v) => (v ? `<strong>${rotulo}:</strong> ${esc(v)}<br>` : '');
  return {
    assunto: `Nova cotação pelo site: ${d.nome}`,
    html: moldura('Nova solicitação de cotação', `<p>${linha('Nome', d.nome)}${linha('E-mail', d.email)}${linha('WhatsApp', d.tel)}${linha('Deseja proteger', d.segmento)}${linha('Valor estimado', d.valor)}${linha('Local do bem', d.local)}</p>
${d.mensagem ? `<p style="white-space:pre-wrap">${esc(d.mensagem)}</p>` : ''}
<p>Para responder ao cliente, use o botão "Responder" deste e-mail.</p>`)
  };
}
