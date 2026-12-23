import crypto from 'node:crypto';
import { q } from './_lib/db.js';
import { handler, send, metodo, query, jsonBody, mesmaOrigem, HttpError, UUID_RE } from './_lib/http.js';
import { exigeUsuario } from './_lib/auth.js';
import { txt } from './_lib/validate.js';
import { geraCodigo, hashCodigo, VALIDADE_DIAS } from './_lib/convites.js';

// Só a seguradora (dono) gera, lista e cancela convites.
export default handler(async (req, res) => {
  const dono = await exigeUsuario(req, 'seguradora');

  if (req.method === 'GET') {
    const convites = await q(
      `select c.id, c.nota, c.criado_em, c.expira_em, c.usado_em, u.email as usado_email,
              case when c.usado_em is not null then 'usado' when c.revogado_em is not null then 'cancelado'
                   when c.expira_em <= now() then 'expirado' else 'disponivel' end as situacao
       from convites c left join usuarios u on u.id = c.usado_por
       order by c.criado_em desc limit 50`);
    return send(res, 200, { convites });
  }

  metodo(req, 'POST');
  mesmaOrigem(req);
  const b = jsonBody(req);

  if (query(req).action === 'cancelar') {
    if (!UUID_RE.test(String(b.id || ''))) throw new HttpError(400, 'Convite inválido.');
    const r = await q(`update convites set revogado_em = now() where id = $1 and usado_em is null and revogado_em is null returning id`, [b.id]);
    if (!r.length) throw new HttpError(409, 'Este convite já foi usado ou cancelado.');
    return send(res, 200, { ok: true });
  }

  const codigo = geraCodigo();
  const [novo] = await q(
    `insert into convites (id, codigo_hash, nota, criado_por, expira_em)
     values ($1,$2,$3,$4, now() + make_interval(days => $5::int)) returning id, expira_em`,
    [crypto.randomUUID(), hashCodigo(codigo), txt(b.nota, 120), dono.id, VALIDADE_DIAS]);
  // O código aparece só agora: no banco fica apenas o hash.
  return send(res, 201, { id: novo.id, codigo, expiraEm: novo.expira_em });
});
