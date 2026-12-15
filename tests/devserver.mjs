// Servidor local para testar o site inteiro SEM Vercel e SEM banco real (usa PGlite em memória).
// Uso:  node tests/devserver.mjs   → http://localhost:3100
// As chamadas externas (Anthropic e Resend) são simuladas.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.SESSION_SECRET ||= 'segredo-de-desenvolvimento-com-mais-de-32-caracteres';
process.env.SETUP_TOKEN ||= 'token-de-desenvolvimento-1234';
process.env.ANTHROPIC_API_KEY ||= 'simulado';
const PORTA = Number(process.env.PORT || 3100);

// Login com Google SIMULADO (só quando GOOGLE_TEST=1): chave RSA local no lugar da Google + endpoint que assina tokens de teste.
const GOOGLE_TESTE = process.env.GOOGLE_TEST === '1';
const chaveG = GOOGLE_TESTE ? crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }) : null;
if (GOOGLE_TESTE) process.env.GOOGLE_CLIENT_ID = 'dev-teste.apps.googleusercontent.com';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const assinaTokenTeste = (q) => {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64u({ alg: 'RS256', kid: 'dev', typ: 'JWT' })}.${b64u({ iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, sub: q.sub || '9001', email: q.email || 'google.teste@gmail.com', email_verified: true, name: q.name || 'Pessoa Google', iat: agora, exp: agora + 3600 })}`;
  return `${corpo}.${crypto.sign('RSA-SHA256', Buffer.from(corpo), chaveG.privateKey).toString('base64url')}`;
};

const pg = new PGlite();
globalThis.__FA_DB__ = async (t, p) => (await pg.query(t, p)).rows;
export const emails = [];
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('anthropic.com')) {
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({
      segurado: 'Ana Souza Ltda', doc: '12.345.678/0001-90', endereco: 'Rua do Ouvidor, 50, Rio de Janeiro', email: 'ana@exemplo.com', tel: '21988887777', apolice: '', finalidade: 'Exposição',
      ini: '2026-03-01', fim: '2027-02-28', local: 'Galeria Central, Centro, RJ', benef: 'Museu Nacional', obs: '',
      obras: [{ titulo: 'Abaporu', artista: 'Tarsila do Amaral', ano: '1928', tecnica: 'Óleo sobre tela', dim: '85 x 73 cm', valor: 'R$ 1.500.000,00' }, { titulo: 'O Lavrador de Café', artista: 'Candido Portinari', ano: '1934', valor: 900000 }] }) }] }), { status: 200 });
  }
  if (GOOGLE_TESTE && String(url).includes('googleapis.com/oauth2/v3/certs')) return new Response(JSON.stringify({ keys: [{ ...chaveG.publicKey.export({ format: 'jwk' }), kid: 'dev', alg: 'RS256', use: 'sig' }] }), { status: 200 });
  if (String(url).includes('resend.com')) { emails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  return fetchReal(url, init);
};

const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };

const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (GOOGLE_TESTE && u.pathname === '/__test/google-token') { res.setHeader('Content-Type', 'text/plain'); return res.end(assinaTokenTeste(Object.fromEntries(u.searchParams.entries()))); }
  if (u.pathname.startsWith('/api/')) {
    const nome = u.pathname.slice(5).replace(/[^a-z]/g, '');
    let mod; try { mod = await import(`../api/${nome}.js`); } catch { res.statusCode = 404; return res.end('{}'); }
    req.query = Object.fromEntries(u.searchParams.entries());
    if (!mod.config?.api?.bodyParser === false || mod.config?.api?.bodyParser !== false) {
      if (String(req.headers['content-type'] || '').includes('application/json')) {
        const parts = []; for await (const c of req) parts.push(c);
        try { req.body = JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { req.body = undefined; }
      }
    }
    return mod.default(req, res);
  }
  let rel = decodeURIComponent(u.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const arq = path.resolve(raiz, '.' + rel);
  if (!arq.startsWith(raiz + path.sep) || arq.includes('node_modules') || arq.includes(`${path.sep}api${path.sep}`) || arq.includes(`${path.sep}tests${path.sep}`) || arq.includes(`${path.sep}db${path.sep}`)) { res.statusCode = 404; return res.end('404'); }
  fs.readFile(arq, (e, b) => { if (e) { res.statusCode = 404; return res.end('404'); } res.setHeader('Content-Type', tipos[path.extname(arq)] || 'application/octet-stream'); res.end(b); });
});
srv.listen(PORTA, () => console.log(`Servidor de teste em http://localhost:${PORTA}  (SETUP_TOKEN=${process.env.SETUP_TOKEN})`));
export const fecha = () => { srv.close(); return pg.close(); };
