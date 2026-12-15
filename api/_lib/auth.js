import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';
import { HttpError, ip } from './http.js';
import { garanteMigracoes } from './migra.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'fa_session';
const DURACAO_S = 60 * 60 * 24 * 7; // 7 dias

/* ---------- Senhas (scrypt, nativo do Node: sem dependências) ---------- */
export async function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(senha, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${h.toString('base64')}`;
}

export async function confereSenha(senha, guardado) {
  try {
    const [alg, N, r, p, salt, hash] = String(guardado).split('$');
    if (alg !== 'scrypt') return false;
    const esperado = Buffer.from(hash, 'base64');
    const h = await scrypt(senha, Buffer.from(salt, 'base64'), esperado.length, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(h, esperado);
  } catch {
    return false;
  }
}

// Usado quando o e-mail não existe, para o tempo de resposta não revelar se a conta existe.
const HASH_FALSO = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
export const confereSenhaFalsa = (senha) => confereSenha(senha, HASH_FALSO);

/* ---------- Sessão: cookie HttpOnly assinado com HMAC ---------- */
function segredo() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new HttpError(503, 'Servidor sem SESSION_SECRET configurado (mínimo 32 caracteres).');
  return s;
}

const b64u = (b) => Buffer.from(b).toString('base64url');

export function criaToken(userId, versao = 0) {
  const corpo = b64u(JSON.stringify({ sub: userId, v: versao, exp: Math.floor(Date.now() / 1000) + DURACAO_S }));
  const ass = crypto.createHmac('sha256', segredo()).update(corpo).digest('base64url');
  return `${corpo}.${ass}`;
}

function leToken(token) {
  const [corpo, ass] = String(token || '').split('.');
  if (!corpo || !ass) return null;
  const esperado = crypto.createHmac('sha256', segredo()).update(corpo).digest();
  let dado;
  try { dado = Buffer.from(ass, 'base64url'); } catch { return null; }
  if (dado.length !== esperado.length || !crypto.timingSafeEqual(dado, esperado)) return null;
  try {
    const p = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
    if (!p.sub || p.exp < Date.now() / 1000) return null;
    return p;
  } catch { return null; }
}

export function setCookieSessao(res, userId, versao = 0) {
  res.setHeader('Set-Cookie',
    `${COOKIE}=${criaToken(userId, versao)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${DURACAO_S}`);
}

export function limpaCookieSessao(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
}

function cookies(req) {
  const out = {};
  for (const par of String(req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0) out[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  return out;
}

// Usuário logado (ou null). O papel vem SEMPRE do banco, nunca do cookie.
export async function usuarioAtual(req) {
  const t = leToken(cookies(req)[COOKIE]);
  if (!t) return null;
  await garanteMigracoes();
  const rows = await q('select id, email, nome, papel, sessao_v from usuarios where id = $1', [t.sub]);
  const u = rows[0];
  // Token de versão antiga (logout/troca de segurança) deixa de valer. Tokens antigos sem "v" valem como versão 0.
  if (!u || (Number.isInteger(t.v) ? t.v : 0) !== u.sessao_v) return null;
  return u;
}

// Invalida TODAS as sessões do usuário (logout seguro: um cookie roubado deixa de funcionar).
export async function revogaSessoes(userId) {
  await q('update usuarios set sessao_v = sessao_v + 1 where id = $1', [userId]);
}

export async function exigeUsuario(req, ...papeis) {
  const u = await usuarioAtual(req);
  if (!u) throw new HttpError(401, 'Faça login para continuar.');
  if (papeis.length && !papeis.includes(u.papel)) throw new HttpError(403, 'Você não tem permissão para esta ação.');
  return u;
}

/* ---------- Limite de tentativas (tabela "limites") ---------- */
export async function contaLimite(chave, janelaMin) {
  const r = await q(
    `select count(*)::int as n from limites where chave = $1 and em > now() - ($2::int * interval '1 minute')`,
    [chave, janelaMin]);
  return r[0].n;
}

export async function registraLimite(chave) {
  await q('insert into limites (chave) values ($1)', [chave]);
  if (Math.random() < 0.05) await q(`delete from limites where em < now() - interval '2 days'`);
}

export async function exigeDentroDoLimite(chave, max, janelaMin, msg) {
  if ((await contaLimite(chave, janelaMin)) >= max) throw new HttpError(429, msg || 'Muitas tentativas. Aguarde alguns minutos.');
}

export { ip };
