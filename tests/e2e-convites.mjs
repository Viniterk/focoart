// Teste no navegador: dono gera o código no painel, cliente cria a conta pelo link, e a troca do e-mail de acesso.
// Requer: node tests/devserver.mjs (banco limpo)
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓', m);
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
const erros = [];
const nova = async (w = 1280, h = 900) => {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
  await p.setRequestInterception(true);
  p.on('request', (r) => (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(r.url()) ? r.abort() : r.continue()));
  const goto0 = p.goto.bind(p); p.goto = async (...a) => { await p.bringToFront(); return goto0(...a); };
  await p.bringToFront();
  p.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) erros.push('console: ' + m.text()); });
  return p;
};
const texto = (p, sel) => p.$eval(sel, (e) => e.textContent);

const rs = await fetch(BASE + '/api/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ token: process.env.SETUP_TOKEN || 'token-de-desenvolvimento-1234', nome: 'Ana Seguradora', email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
assert.equal(rs.status, 200);

const s = await nova();
await s.goto(BASE + '/certificados/seguradora/', { waitUntil: 'networkidle2' });
await s.type('#l-email', 'ana@seguradora.com'); await s.type('#l-senha', 'senha-segura-123');
await s.click('#f-login button[type=submit]');
await s.waitForSelector('#v-app:not([hidden])');
assert.equal((await texto(s, '.topbar .area-nome')).trim(), 'Área da seguradora');
assert.ok(!(await texto(s, '.topbar')).includes('Área do segurado')); ok('cabeçalho do perfil mostra "Área da seguradora"');
await s.click('[data-aba=convites]');
await s.waitForFunction(() => /Nenhum código/.test(document.querySelector('#conv-lista').textContent));
await s.type('#conv-nota', 'Galeria Horizonte');
await s.click('#conv-gerar');
await s.waitForSelector('#conv-novo:not([hidden])');
const codigo = await texto(s, '#conv-codigo');
assert.match(codigo, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
await s.waitForFunction(() => /Galeria Horizonte/.test(document.querySelector('#conv-lista').textContent)); ok('dono gera o código e ele aparece na lista como disponível');
await s.screenshot({ path: '/tmp/convites-painel.png', fullPage: true });

const c = await nova();
await c.goto(BASE + '/certificados/?convite=' + codigo, { waitUntil: 'networkidle2' });
await c.waitForSelector('#f-criar:not([hidden])');
assert.equal(await c.$eval('#c-convite', (e) => e.value), codigo);
assert.ok(!c.url().includes('convite=')); ok('link de convite abre "Criar conta" com o código preenchido e limpa a URL');
await c.screenshot({ path: '/tmp/convites-criar.png' });
await c.type('#c-nome', 'Galeria Horizonte'); await c.type('#c-email', 'galeria@exemplo.com'); await c.type('#c-senha', 'Teste@2026abc');
await c.click('#f-criar button[type=submit]');
await c.waitForSelector('#v-app:not([hidden])'); ok('cliente cria a conta com o código');

const d = await nova(390, 844);
await d.goto(BASE + '/certificados/?convite=' + codigo, { waitUntil: 'networkidle2' });
await d.type('#c-nome', 'Outro'); await d.type('#c-email', 'outro@exemplo.com'); await d.type('#c-senha', 'Teste@2026abc');
await d.click('#f-criar button[type=submit]');
await d.waitForFunction(() => /inválido, já usado/.test(document.querySelector('#auth-msg-criar').textContent)); ok('o mesmo código não cria uma segunda conta (mensagem clara)');

await s.click('[data-aba=lista]'); await s.click('[data-aba=convites]');
await s.waitForFunction(() => /galeria@exemplo.com/.test(document.querySelector('#conv-lista').textContent)); ok('painel mostra quem usou o código');
await s.click('#conv-gerar'); await s.waitForSelector('#conv-lista .btn.perigo');
await s.click('#conv-lista .btn.perigo');
await s.waitForFunction(() => /Cancelado/.test(document.querySelector('#conv-lista').textContent)); ok('dono cancela um código não usado');

await s.type('#em-novo', 'marcelocruz@focoart.com.br'); await s.type('#em-repete', 'marcelocruz@focoart.com.b'); await s.type('#em-senha', 'senha-segura-123');
await s.click('#f-email button[type=submit]');
await s.waitForFunction(() => /não são iguais/.test(document.querySelector('#em-msg').textContent));
await s.type('#em-repete', 'r');
await s.click('#f-email button[type=submit]');
await s.waitForFunction(() => /No próximo login use marcelocruz@focoart.com.br/.test(document.querySelector('#em-msg').textContent));
assert.equal(await texto(s, '#email-atual'), 'marcelocruz@focoart.com.br'); ok('e-mail de acesso trocado pelo painel');
await s.setViewport({ width: 390, height: 844 }); await sleep(300);
assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'rolagem horizontal no celular'); ok('aba de convites cabe no celular');
await s.screenshot({ path: '/tmp/convites-celular.png', fullPage: true });

await browser.close();
assert.deepEqual(erros, [], 'erros de console/JS: ' + erros.join(' | '));
ok('sem erros de JavaScript no console');
console.log('\nOK — convites (navegador)');
