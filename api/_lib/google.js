import crypto from 'node:crypto';
import { HttpError } from './http.js';

// Login com Google ("Entrar com Google"): o navegador recebe um ID token (JWT) assinado pela Google
// e o servidor o VERIFICA aqui — assinatura RS256 com as chaves públicas da Google, emissor, público (nosso Client ID),
// validade e e-mail verificado. Nada que vem do navegador é aceito sem essa verificação.
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const EMISSORES = ['https://accounts.google.com', 'accounts.google.com'];
const MAX_IDADE_S = 15 * 60; // token mais velho que isso é recusado (reduz a janela de reutilização)

export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();

let cache = { chaves: null, ate: 0, ultimaForca: 0 };
async function chavesGoogle(forcar = false) {
  const agora = Date.now();
  if (!forcar && cache.chaves && agora < cache.ate) return cache.chaves;
  if (forcar && agora - cache.ultimaForca < 60000 && cache.chaves) return cache.chaves; // evita martelar a Google com "kid" aleatório
  if (forcar) cache.ultimaForca = agora;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(JWKS_URL, { signal: ctl.signal });
    if (!r.ok) throw new Error('jwks');
    const j = await r.json();
    if (!Array.isArray(j.keys)) throw new Error('jwks');
    cache = { ...cache, chaves: j.keys, ate: agora + 60 * 60 * 1000 };
    return cache.chaves;
  } catch {
    if (cache.chaves) return cache.chaves; // usa a cópia antiga se a Google estiver fora do ar
    throw new HttpError(503, 'Não foi possível validar o login com Google agora. Tente de novo em instantes.');
  } finally {
    clearTimeout(t);
  }
}
export const limpaCacheGoogle = () => { cache = { chaves: null, ate: 0, ultimaForca: 0 }; };

const recusa = () => new HttpError(401, 'Não foi possível validar o login com Google. Tente novamente.');

export async function verificaIdToken(token) {
  const cid = googleClientId();
  if (!cid) throw new HttpError(404, 'Login com Google não está ativado.');
  if (typeof token !== 'string' || token.length > 4096 || token.split('.').length !== 3) throw recusa();
  const [h64, p64, s64] = token.split('.');
  let cab, c;
  try {
    cab = JSON.parse(Buffer.from(h64, 'base64url').toString('utf8'));
    c = JSON.parse(Buffer.from(p64, 'base64url').toString('utf8'));
  } catch { throw recusa(); }
  if (!cab || cab.alg !== 'RS256' || typeof cab.kid !== 'string' || !c || typeof c !== 'object') throw recusa();

  let jwk = (await chavesGoogle()).find((k) => k.kid === cab.kid);
  if (!jwk) jwk = (await chavesGoogle(true)).find((k) => k.kid === cab.kid);
  if (!jwk || jwk.kty !== 'RSA') throw recusa();
  let assinaturaOk = false;
  try {
    const pub = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    assinaturaOk = crypto.verify('RSA-SHA256', Buffer.from(`${h64}.${p64}`), pub, Buffer.from(s64, 'base64url'));
  } catch { assinaturaOk = false; }
  if (!assinaturaOk) throw recusa();

  const agora = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!EMISSORES.includes(c.iss) || !aud.includes(cid)) throw recusa();
  if (!Number.isFinite(c.exp) || c.exp < agora - 30) throw recusa();
  if (!Number.isFinite(c.iat) || c.iat > agora + 60 || agora - c.iat > MAX_IDADE_S) throw recusa();
  if (typeof c.sub !== 'string' || !c.sub || c.sub.length > 100) throw recusa();
  if (c.email_verified !== true && c.email_verified !== 'true') throw new HttpError(403, 'O e-mail desta conta Google não está verificado.');
  const email = String(c.email || '').trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw recusa();
  return { sub: c.sub, email, nome: String(c.name || '').trim().slice(0, 150) };
}
