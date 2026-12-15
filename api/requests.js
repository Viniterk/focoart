import crypto from 'node:crypto';
import { q } from './_lib/db.js';
import { handler, send, metodo, query, jsonBody, mesmaOrigem, HttpError, UUID_RE } from './_lib/http.js';
import { exigeUsuario, exigeDentroDoLimite, registraLimite } from './_lib/auth.js';
import { validaSolicitacao } from './_lib/validate.js';
import { garanteMigracoes } from './_lib/migra.js';
import { carregaConfig, prontoParaEmitir } from './_lib/config.js';
import { carregaSolicitacao } from './_lib/solicitacoes.js';
import { enviaEmail, emailConfirmacao, emailAvisoSeguradora, emailDecisao } from './_lib/mail.js';

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem letras/números ambíguos (0/O, 1/I/L)
const novoProtocolo = () => Array.from({ length: 6 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');

export default handler(async (req, res) => {
  const u = await exigeUsuario(req);
  const { id, action } = query(req);

  /* ---------- Listagem / detalhe ---------- */
  if (req.method === 'GET') {
    if (id) {
      const { s, obras } = await carregaSolicitacao(id, u);
      return send(res, 200, { solicitacao: s, obras });
    }
    const status = ['pendente', 'emitido', 'recusado'].includes(query(req).status) ? query(req).status : null;
    const dono = u.papel === 'seguradora' ? null : u.id; // segurado: SEMPRE filtrado no servidor
    const rows = await q(
      `select s.id, s.protocolo, s.status, s.segurado_nome, s.valor_total, s.criado_em, s.emitido_em,
              (select count(*) from obras o where o.solicitacao_id = s.id)::int as n_obras
       from solicitacoes s
       where ($1::uuid is null or s.user_id = $1::uuid) and ($2::text is null or s.status = $2::text)
       order by s.criado_em desc limit 500`, [dono, status]);
    return send(res, 200, { solicitacoes: rows.map((r) => ({ ...r, valor_total: Number(r.valor_total) })) });
  }

  metodo(req, 'POST');
  mesmaOrigem(req);

  /* ---------- Decisões da seguradora ---------- */
  if (id) {
    if (u.papel !== 'seguradora') throw new HttpError(403, 'Você não tem permissão para esta ação.');
    if (!UUID_RE.test(id)) throw new HttpError(404, 'Solicitação não encontrada.');
    let linhas;

    if (action === 'emitir') {
      const cfg = await carregaConfig();
      if (!prontoParaEmitir(cfg)) {
        throw new HttpError(409, 'Antes de emitir, cadastre o nome do signatário e a assinatura em Configurações.');
      }
      // UPDATE condicional = atômico: impede emitir duas vezes e trava o conteúdo (snapshot do modelo).
      linhas = await q(
        `with u as (
           update solicitacoes set status = 'emitido', emitido_em = now(), emitido_por_nome = $2, emitido_por_user = $3,
                  config_emissao = $4::jsonb, recusado_em = null, recusa_motivo = ''
           where id = $1 and status = 'pendente' returning id
         ), e as (insert into eventos (solicitacao_id, tipo, por_user) select id, 'emitido', $3 from u returning 1)
         select id from u`, [id, cfg.sigNome, u.id, JSON.stringify(cfg)]);
    } else if (action === 'recusar') {
      const motivo = String(jsonBody(req).motivo || '').slice(0, 500).trim();
      linhas = await q(
        `with u as (
           update solicitacoes set status = 'recusado', recusado_em = now(), recusa_motivo = $2
           where id = $1 and status = 'pendente' returning id
         ), e as (insert into eventos (solicitacao_id, tipo, por_user) select id, 'recusado', $3 from u returning 1)
         select id from u`, [id, motivo, u.id]);
    } else if (action === 'reabrir') {
      linhas = await q(
        `with u as (
           update solicitacoes set status = 'pendente', recusado_em = null, recusa_motivo = ''
           where id = $1 and status = 'recusado' returning id
         ), e as (insert into eventos (solicitacao_id, tipo, por_user) select id, 'reaberto', $2 from u returning 1)
         select id from u`, [id, u.id]);
    } else {
      throw new HttpError(404, 'Ação desconhecida.');
    }

    if (!linhas.length) {
      const existe = await q('select status from solicitacoes where id = $1', [id]);
      if (!existe.length) throw new HttpError(404, 'Solicitação não encontrada.');
      throw new HttpError(409, `Esta solicitação já está "${existe[0].status}" e não pode receber essa ação.`);
    }

    const { s } = await carregaSolicitacao(id, u);
    if (action === 'emitir' || action === 'recusar') {
      const m = emailDecisao(s, action === 'emitir', s.recusa_motivo);
      await enviaEmail({ para: s.segurado_email, assunto: m.assunto, html: m.html });
    }
    return send(res, 200, { ok: true, solicitacao: s });
  }

  /* ---------- Nova solicitação ---------- */
  await garanteMigracoes();
  const v = validaSolicitacao(jsonBody(req), (await carregaConfig()).campos);
  if (!v.ok) throw new HttpError(400, 'Confira os campos destacados.', { erros: v.erros });
  const d = v.dados;
  // Anti-abuso: limita solicitações por usuário e e-mails automáticos por destinatário
  // (sem isso, alguém logado poderia usar o formulário para mandar e-mails em nome da Foco Art).
  await exigeDentroDoLimite(`sol:${u.id}`, 15, 60, 'Muitas solicitações em pouco tempo. Aguarde um pouco e tente de novo.');
  await exigeDentroDoLimite(`solmail:${d.segurado_email.toLowerCase()}`, 5, 60, 'Já enviamos várias confirmações para este e-mail. Tente mais tarde.');
  const idNovo = crypto.randomUUID();
  let protocolo = '';
  for (let tent = 0; tent < 6 && !protocolo; tent++) {
    const p = novoProtocolo();
    try {
      await q(
        `with s as (
           insert into solicitacoes (id, protocolo, user_id, segurado_nome, segurado_doc, segurado_endereco, segurado_email,
             segurado_tel, apolice, finalidade, vigencia_inicio, vigencia_fim, local_risco, beneficiario, observacoes, valor_total, extras)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$18::jsonb) returning id
         ), o as (
           insert into obras (solicitacao_id, ordem, titulo, artista, ano, tecnica, dimensoes, valor)
           select (select id from s), t.ord, t.o->>'titulo', t.o->>'artista', coalesce(t.o->>'ano',''),
                  coalesce(t.o->>'tecnica',''), coalesce(t.o->>'dim',''), (t.o->>'valor')::numeric
           from jsonb_array_elements($17::jsonb) with ordinality as t(o, ord) returning 1
         ), e as (insert into eventos (solicitacao_id, tipo, por_user) select id, 'criado', $3 from s returning 1)
         select id from s`,
        [idNovo, p, u.id, d.segurado_nome, d.segurado_doc, d.segurado_endereco, d.segurado_email, d.segurado_tel,
          d.apolice, d.finalidade, d.vigencia_inicio, d.vigencia_fim, d.local_risco, d.beneficiario, d.observacoes,
          d.valor_total, JSON.stringify(v.obras), JSON.stringify(v.extras)]);
      protocolo = p;
    } catch (e) {
      if (!(e && e.code === '23505')) throw e; // só repete se for colisão do protocolo
    }
  }
  if (!protocolo) throw new HttpError(500, 'Não foi possível gerar o protocolo. Tente novamente.');
  await registraLimite(`sol:${u.id}`);
  await registraLimite(`solmail:${d.segurado_email.toLowerCase()}`);

  // E-mails (melhor esforço): confirmação ao segurado + aviso à seguradora.
  const resumo = { ...d, protocolo };
  const c = emailConfirmacao(resumo, v.obras.length);
  const avisos = [enviaEmail({ para: d.segurado_email, assunto: c.assunto, html: c.html })];
  let destinos = (process.env.NOTIFY_EMAIL || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!destinos.length) destinos = (await q(`select email from usuarios where papel = 'seguradora'`)).map((r) => r.email);
  if (destinos.length) {
    const a = emailAvisoSeguradora(resumo, v.obras.length);
    avisos.push(enviaEmail({ para: destinos, assunto: a.assunto, html: a.html }));
  }
  await Promise.allSettled(avisos);

  return send(res, 201, { ok: true, id: idNovo, protocolo });
});
