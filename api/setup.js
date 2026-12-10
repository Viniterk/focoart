import crypto from 'node:crypto';
import { q } from './_lib/db.js';
import { SCHEMA } from './_lib/schema.js';
import { handler, send, metodo, jsonBody, mesmaOrigem, HttpError, ip } from './_lib/http.js';
import { hashSenha, exigeDentroDoLimite, registraLimite } from './_lib/auth.js';
import { txt, emailValido } from './_lib/validate.js';

// Configuração inicial: cria as tabelas e a conta da seguradora.
// Protegida por SETUP_TOKEN (variável de ambiente). Depois de usar, REMOVA a variável SETUP_TOKEN na Vercel
// e este endpoint passa a responder 404.
function tokenConfere(informado) {
  const esperado = process.env.SETUP_TOKEN || '';
  if (esperado.length < 16) return false;
  const a = crypto.createHash('sha256').update(String(informado || '')).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

export default handler(async (req, res) => {
  if (!process.env.SETUP_TOKEN) throw new HttpError(404, 'Não encontrado.');
  metodo(req, 'POST');
  mesmaOrigem(req);
  const b = jsonBody(req);
  const chave = `setup:${ip(req)}`;

  // O limite de tentativas depende das tabelas; se ainda não existem, a 1ª chamada válida as cria.
  let tabelasOk = true;
  try { await exigeDentroDoLimite(chave, 6, 60); } catch (e) {
    if (e instanceof HttpError) throw e;
    tabelasOk = false;
  }

  if (!tokenConfere(b.token)) {
    if (tabelasOk) await registraLimite(chave);
    throw new HttpError(403, 'Código de configuração incorreto.');
  }

  const nome = txt(b.nome, 150);
  const email = txt(b.email, 254).toLowerCase();
  const senha = typeof b.senha === 'string' ? b.senha : '';
  if (!nome) throw new HttpError(400, 'Informe o nome.');
  if (!emailValido(email)) throw new HttpError(400, 'Informe um e-mail válido.');
  if (senha.length < 10 || senha.length > 200) throw new HttpError(400, 'Use uma senha de 10 a 200 caracteres.');

  for (const stmt of SCHEMA) await q(stmt);

  // Cria a conta da seguradora; se o e-mail já existir, promove a "seguradora" e redefine a senha.
  await q(
    `insert into usuarios (id, email, nome, senha_hash, papel) values ($1,$2,$3,$4,'seguradora')
     on conflict (email) do update set nome = excluded.nome, senha_hash = excluded.senha_hash, papel = 'seguradora'`,
    [crypto.randomUUID(), email, nome, await hashSenha(senha)]);
  return send(res, 200, { ok: true });
});
