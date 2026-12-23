// Formulário "Solicitar cotação" da página inicial: envia os dados por e-mail para a Foco Art.
// É público (não exige login), por isso tem limite de envios e não manda nada para o e-mail digitado.
import { handler, send, metodo, jsonBody, mesmaOrigem, HttpError, ip } from './_lib/http.js';
import { exigeDentroDoLimite, registraLimite } from './_lib/auth.js';
import { txt, emailValido } from './_lib/validate.js';
import { enviaEmail, emailCotacao } from './_lib/mail.js';
import { destinosAviso } from './_lib/avisos.js';

export default handler(async (req, res) => {
  metodo(req, 'POST');
  mesmaOrigem(req);
  const b = jsonBody(req);
  // Campo invisível: pessoas não preenchem, robôs de spam sim.
  if (txt(b.site, 100)) return send(res, 200, { ok: true });

  const d = {
    nome: txt(b.nome, 150), email: txt(b.email, 254).toLowerCase(), tel: txt(b.tel, 40),
    segmento: txt(b.segmento, 80), valor: txt(b.valor, 60), local: txt(b.local, 60), mensagem: txt(b.mensagem, 2000)
  };
  if (!d.nome) throw new HttpError(400, 'Informe seu nome.');
  if (!emailValido(d.email)) throw new HttpError(400, 'Informe um e-mail válido.');

  const chaveIp = `cot:${ip(req)}`;
  await exigeDentroDoLimite(chaveIp, 5, 60, 'Muitos envios deste endereço. Tente mais tarde ou fale pelo WhatsApp.');
  // Teto geral: protege a cota diária de e-mails, usada também pelos certificados.
  await exigeDentroDoLimite('cot:todos', 40, 24 * 60, 'Não conseguimos enviar agora. Fale pelo WhatsApp.');
  await registraLimite(chaveIp);
  await registraLimite('cot:todos');

  const m = emailCotacao(d);
  const enviado = await enviaEmail({ para: await destinosAviso(), assunto: m.assunto, html: m.html, responderPara: d.email });
  // Nunca dizer "recebido" se o e-mail não saiu: o pedido se perderia.
  if (!enviado) throw new HttpError(502, 'Não conseguimos enviar agora. Fale com a gente pelo WhatsApp.');
  return send(res, 200, { ok: true });
});
