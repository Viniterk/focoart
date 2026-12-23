// Teste no navegador do "Continuar com o Google": a biblioteca da Google é SUBSTITUÍDA por uma simulação (não acessa a Google),
// mas o token é assinado de verdade e verificado pelo nosso servidor.
// Requer: GOOGLE_TEST=1 node tests/devserver.mjs   (banco limpo)
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓', m);
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
const erros = [];

const GIS_FALSO = `
window.google = { accounts: { id: {
  initialize(o) { window.__gcb = o.callback; },
  renderButton(el) { el.replaceChildren(); const b = document.createElement('button'); b.id = 'gis-falso'; b.type = 'button'; b.textContent = 'Continuar com o Google (simulado)';
    b.onclick = async () => { const t = await (await fetch('/__test/google-token?' + (window.__q || ''))).text(); window.__gcb({ credential: t }); }; el.append(b); }
} } };`;

const nova = async ({ gis = true, query = '' } = {}) => {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 1280, height: 900 });
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('https://accounts.google.com/gsi/client')) return gis ? r.respond({ status: 200, contentType: 'text/javascript', body: GIS_FALSO }) : r.abort();
    if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(u)) return r.abort();
    r.continue();
  });
  const goto0 = p.goto.bind(p); p.goto = async (...a) => { await p.bringToFront(); return goto0(...a); };
  await p.bringToFront();
  await p.evaluateOnNewDocument((q) => { window.__q = q; }, query);
  p.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource|ERR_FAILED/.test(m.text())) erros.push('console: ' + m.text()); });
  return p;
};
const texto = (p, sel) => p.$eval(sel, (e) => e.textContent);

// O servidor de teste começa com o banco vazio: o setup cria as tabelas (e a conta da seguradora).
const rs = await fetch(BASE + '/api/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ token: process.env.SETUP_TOKEN || 'token-de-desenvolvimento-1234', nome: 'Ana Seguradora', email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
assert.equal(rs.status, 200);

// Gera um código de convite pela API (como o dono faria no painel).
const convite = async () => {
  const h = { 'content-type': 'application/json', origin: BASE };
  const l = await fetch(BASE + '/api/auth?action=login', { method: 'POST', headers: h, body: JSON.stringify({ email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
  const g = await fetch(BASE + '/api/convites', { method: 'POST', headers: { ...h, cookie: l.headers.get('set-cookie').split(';')[0] }, body: '{}' });
  return (await g.json()).codigo;
};
// 1) Página /certificados/ deslogada: botão do Google aparece e entra
let p = await nova({ query: 'email=joao.google@gmail.com&sub=111&name=Joao%20Google' });
await p.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#google-slot #gis-falso', { timeout: 8000 });
assert.equal(await p.$eval('#google-slot', (e) => e.hidden), false); ok('botão "Continuar com o Google" aparece em /certificados/ quando o servidor tem o Client ID');
await p.click('#gis-falso');
await p.waitForSelector('#google-slot .fa-convite input', { timeout: 8000 });
ok('conta nova pelo Google pede o código de convite');
await p.screenshot({ path: '/tmp/google-0-convite.png' });
await p.type('#google-slot .fa-convite input', await convite());
await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), p.click('#google-slot .fa-convite button')]);
await sleep(800);
const me = await p.evaluate(async () => (await (await fetch('/api/auth?action=me')).json()).usuario);
assert.equal(me?.email, 'joao.google@gmail.com'); assert.equal(me.papel, 'segurado'); ok('login pelo botão criou a conta de cliente e a sessão (cookie) já está ativa');
await p.screenshot({ path: '/tmp/google-1-certificados-logado.png' });

// 2) Home: sessão compartilhada + ícone mostra iniciais
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('.fa-conta-btn.logado', { timeout: 8000 });
assert.equal((await texto(p, '.fa-conta-btn')).trim(), 'JG'); ok('home reconhece a mesma sessão (ícone "JG")');
await p.close();

// 3) Home deslogada: botão dentro da janela do ícone
p = await nova({ query: 'email=maria.google@gmail.com&sub=222&name=Maria%20Google' });
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#conta-slot .fa-conta-btn');
await p.click('#conta-slot .fa-conta-btn');
await p.waitForSelector('.fa-dialog #gis-falso', { timeout: 8000 });
await p.screenshot({ path: '/tmp/google-2-modal.png' });
await p.click('#gis-falso');
await p.waitForSelector('.fa-dialog .fa-convite input', { timeout: 8000 });
await p.screenshot({ path: '/tmp/google-3-modal-convite.png' });
await p.type('.fa-dialog .fa-convite input', await convite());
await p.click('.fa-dialog .fa-convite button');
await p.waitForSelector('.fa-conta-btn.logado', { timeout: 8000 });
assert.equal(await p.$('.fa-overlay'), null);
assert.equal((await texto(p, '.fa-conta-btn')).trim(), 'MG'); ok('login pela janela da home: fecha a janela e o ícone vira "MG" sem recarregar');
await p.close();

// 4) Conta Google não entra por senha, com mensagem clara
p = await nova();
await p.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }).catch(() => {});
const r = await p.evaluate(async () => { const x = await fetch('/api/auth?action=login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'maria.google@gmail.com', senha: 'qualquer-senha-123' }) }); return { s: x.status, j: await x.json() }; });
assert.equal(r.s, 401); assert.match(r.j.erro, /Google/); ok('conta criada com Google não entra com senha (mensagem orienta a usar o botão)');
await p.close();

// 5) Biblioteca da Google bloqueada (bloqueador de anúncios): o botão some e o login por e-mail continua funcionando
p = await nova({ gis: false });
await p.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }).catch(() => {});
await sleep(1200);
assert.equal(await p.$eval('#google-slot', (e) => e.hidden), true);
assert.ok(await p.$('#f-entrar input[type=email]')); ok('se a biblioteca da Google for bloqueada, o botão some e o login com e-mail e senha segue normal');
await p.close();

await browser.close();
assert.deepEqual(erros, [], 'erros de console/JS: ' + erros.join(' | '));
ok('sem erros de JavaScript no console');
console.log('\nOK — login com Google (navegador)');
