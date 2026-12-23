// Teste no navegador do login único (ícone no topo, janela, portal real da home e sessão compartilhada).
// Requer o servidor de teste rodando em um banco limpo (node tests/devserver.mjs).
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:3100';
const TOKEN = process.env.SETUP_TOKEN || 'token-de-desenvolvimento-1234';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓', m);
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
const erros = [];
const nova = async (w = 1280, h = 900) => {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
  // Fontes/CDNs externos são cortados no teste: evita lentidão aleatória quando a rede de teste bloqueia esses hosts.
  await p.setRequestInterception(true);
  p.on('request', (r) => (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(r.url()) ? r.abort() : r.continue()));
  // Páginas em segundo plano têm requestAnimationFrame pausado, o que faz os waitForSelector do Puppeteer atrasarem: sempre traz a página para a frente.
  const goto0 = p.goto.bind(p); p.goto = async (...a) => { await p.bringToFront(); return goto0(...a); };
  await p.bringToFront();
  p.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) erros.push('console: ' + m.text()); });
  return p;
};
const shot = (p, n, opts = {}) => p.screenshot({ path: `/tmp/conta-${n}.png`, ...opts });
const texto = (p, sel) => p.$eval(sel, (e) => e.textContent);

// Conta da seguradora (setup) + uma solicitação emitida e uma pendente, feitas pela API
const post = (caminho, corpo, cookie) => fetch(BASE + caminho, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(corpo) });
let r = await post('/api/setup', { token: TOKEN, nome: 'Ana Seguradora', email: 'ana@seguradora.com', senha: 'senha-segura-123' });
assert.equal(r.status, 200);

// ---------- Home deslogada ----------
let p = await nova(1280);
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#conta-slot .fa-conta-btn');
assert.equal(await p.$('#conta-slot .fa-conta-btn.logado'), null);
const pos = await p.$eval('#conta-slot', (e) => { const b = e.getBoundingClientRect(); return { dir: window.innerWidth - b.right, topo: b.top, alt: b.height }; });
assert.ok(pos.dir < 400 && pos.topo < 60, 'ícone fica no canto superior direito'); ok('ícone de conta no canto superior direito (deslogado)');
assert.equal(await p.$('#portal .ptab'), null, 'abas falsas do portal removidas');
assert.ok(!(await p.content()).includes('Carlos Menezes'), 'dados falsos removidos'); ok('login falso e dados de demonstração removidos do Portal');
await p.evaluate(() => document.querySelector('#portal').scrollIntoView());
await sleep(900);
assert.match(await texto(p, '#portal-conta'), /Entrar/); ok('Portal pede login (deslogado)');
await shot(p, '1-home-deslogada', { clip: { x: 0, y: 0, width: 1280, height: 120 } });
await shot(p, '2-portal-deslogado');

// Gera um código de convite pela API (como o dono faria no painel).
const convite = async () => {
  const h = { 'content-type': 'application/json', origin: BASE };
  const l = await fetch(BASE + '/api/auth?action=login', { method: 'POST', headers: h, body: JSON.stringify({ email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
  const g = await fetch(BASE + '/api/convites', { method: 'POST', headers: { ...h, cookie: l.headers.get('set-cookie').split(';')[0] }, body: '{}' });
  return (await g.json()).codigo;
};
// ---------- Criar conta pelo ícone ----------
await p.click('#conta-slot .fa-conta-btn');
await p.waitForSelector('.fa-dialog');
await shot(p, '3-modal');
await p.click('.fa-abas button:nth-child(2)');
await p.type('#fa-c-convite', await convite()); await p.type('#fa-c-nome', 'Maria Teste da Silva'); await p.type('#fa-c-email', 'maria@exemplo.com'); await p.type('#fa-c-senha', 'Teste@2026abc');
await p.click('.fa-dialog form:not([hidden]) .fa-enviar');
await p.waitForSelector('.fa-conta-btn.logado', { timeout: 8000 });
assert.equal(await p.$('.fa-overlay'), null);
assert.equal((await texto(p, '.fa-conta-btn')).trim(), 'MS'); ok('criou conta pela janela; ícone virou as iniciais "MS" sem recarregar');
await sleep(500);
assert.match(await texto(p, '#portal-conta'), /Olá, Maria/); ok('Portal da home mostra o nome da cliente');

// ---------- Mesma sessão nas páginas de certificados ----------
await p.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#v-app:not([hidden])', { timeout: 8000 });
assert.equal(await p.$eval('#v-auth', (e) => e.hidden), true); ok('/certificados/ já abre logada, sem pedir login de novo');
assert.equal((await texto(p, '.fa-conta-btn')).trim(), 'MS'); ok('ícone com iniciais também na página de certificados');
assert.equal(await p.$eval('#email', (e) => e.value), 'maria@exemplo.com');

// cria uma solicitação pela API usando os cookies desta sessão
const cookies = (await p.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
r = await post('/api/requests', {
  segurado: 'Galeria Exemplo Ltda', doc: '12.345.678/0001-90', endereco: 'Rua das Flores, 123, Rio de Janeiro/RJ', email: 'contato@exemplo.com', tel: '(21) 99999-0000',
  apolice: '', finalidade: 'Exposição', ini: '2027-01-01', fim: '2027-12-31', local: 'Galeria Exemplo', benef: '', obs: '',
  obras: [{ titulo: 'Paisagem ao Entardecer', artista: 'Artista Fictício A', ano: '1985', tecnica: 'Óleo sobre tela', dimensoes: '80 x 60 cm', valor: 150000 }, { titulo: 'Retrato Imaginário', artista: 'Artista Fictício B', ano: '1992', tecnica: 'Acrílica', dimensoes: '50 x 40 cm', valor: 80000 }]
}, cookies);
assert.equal(r.status, 201, 'solicitação criada: ' + r.status);

// volta à home: o portal mostra as solicitações reais
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#portal-conta .fa-stats', { timeout: 8000 });
const t = await texto(p, '#portal-conta');
assert.match(t, /Em análise/); assert.match(t, /Protocolo [A-Z0-9]{6}/); assert.match(t, /R\$\s?230\.000,00/); ok('Portal da home lista a solicitação real (protocolo, obras e valor)');
await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#portal').scrollIntoView(); }); await sleep(1300);
await (await p.$('#portal-conta')).screenshot({ path: '/tmp/conta-4-portal-logado.png' });
await p.evaluate(() => window.scrollTo(0, 0)); await sleep(300);

// ---------- Menu da conta ----------
await p.click('#conta-slot .fa-conta-btn'); await sleep(200);
assert.equal(await p.$eval('.fa-menu', (e) => e.hidden), false);
const itens = await p.$$eval('.fa-menu a, .fa-menu button', (els) => els.map((e) => e.textContent.trim()));
assert.deepEqual(itens, ['Solicitar certificado', 'Meus certificados', 'Portal do cliente', 'Sair']); ok('menu da conta: ' + itens.join(' · '));
await shot(p, '5-menu', { clip: { x: 880, y: 0, width: 400, height: 330 } });
await p.keyboard.press('Escape'); await sleep(100);
assert.equal(await p.$eval('.fa-menu', (e) => e.hidden), true); ok('Esc fecha o menu');

// "Meus certificados" abre direto a lista
await p.click('#conta-slot .fa-conta-btn'); await sleep(150);
await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), p.click('.fa-menu a[href="/certificados/#minhas"]')]);
await p.waitForSelector('#p-minhas:not([hidden])', { timeout: 8000 }); ok('"Meus certificados" abre direto em Minhas solicitações');

// ---------- Sair desloga em todo o site ----------
await p.click('#conta-slot .fa-conta-btn'); await sleep(150);
await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), p.click('.fa-menu button')]);
await p.waitForSelector('#v-auth:not([hidden])', { timeout: 8000 });
assert.equal(await p.$('.fa-conta-btn.logado'), null); ok('Sair no menu desloga e a página de certificados volta ao login');
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#conta-slot .fa-conta-btn');
assert.equal(await p.$('.fa-conta-btn.logado'), null); ok('home também fica deslogada (sessão única)');

// ---------- Erro de senha na janela ----------
await p.click('#conta-slot .fa-conta-btn'); await p.waitForSelector('.fa-dialog');
await p.type('#fa-e-email', 'maria@exemplo.com'); await p.type('#fa-e-senha', 'senha-errada-123');
await p.click('.fa-dialog form:not([hidden]) .fa-enviar');
await p.waitForFunction(() => /incorretos/.test(document.querySelector('.fa-msg')?.textContent || ''), { timeout: 8000 });
ok('senha errada mostra mensagem na janela'); await p.keyboard.press('Escape'); await sleep(100);
assert.equal(await p.$('.fa-overlay'), null); ok('Esc fecha a janela de login');

// ---------- Entrar pela página de certificados (ícone) ----------
await p.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }).catch(() => {});
await p.waitForSelector('#v-auth:not([hidden])');
await p.click('#conta-slot .fa-conta-btn'); await p.waitForSelector('.fa-dialog');
await p.type('#fa-e-email', 'maria@exemplo.com'); await p.type('#fa-e-senha', 'Teste@2026abc');
await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), p.click('.fa-dialog form:not([hidden]) .fa-enviar')]);
await p.waitForSelector('#v-app:not([hidden])', { timeout: 8000 }); ok('login pelo ícone dentro de /certificados/ leva direto ao formulário');
await p.close();

// ---------- Seguradora: mesmo ícone, menu e portal ----------
const s = await nova(1280);
await s.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await s.click('#conta-slot .fa-conta-btn'); await s.waitForSelector('.fa-dialog');
await s.type('#fa-e-email', 'ana@seguradora.com'); await s.type('#fa-e-senha', 'senha-segura-123');
await s.click('.fa-dialog form:not([hidden]) .fa-enviar');
await s.waitForSelector('.fa-conta-btn.logado', { timeout: 8000 }); await sleep(600);
assert.match(await texto(s, '#portal-conta'), /Aguardando/); assert.match(await texto(s, '#portal-conta'), /Abrir área da seguradora/); ok('seguradora logada na home vê contagem de pendentes e atalho para o painel');
await s.click('#conta-slot .fa-conta-btn'); await sleep(150);
assert.deepEqual(await s.$$eval('.fa-menu a, .fa-menu button', (els) => els.map((e) => e.textContent.trim())), ['Área da seguradora', 'Sair']); ok('menu da seguradora: Área da seguradora · Sair');
await Promise.all([s.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), s.click('.fa-menu a[href="/certificados/seguradora/"]')]);
await s.waitForSelector('#v-app:not([hidden]), #v-login:not([hidden])', { timeout: 8000 });
assert.equal(await s.$('#v-login:not([hidden])'), null); ok('painel da seguradora abre já logado, sem novo login');
await s.close();

// ---------- Celular ----------
const m = await nova(390, 844);
await m.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
await m.waitForSelector('#conta-slot .fa-conta-btn');
const visivel = await m.$eval('#conta-slot .fa-conta-btn', (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right <= window.innerWidth && b.left >= 0; });
assert.ok(visivel); ok('ícone de conta visível no celular (390px)');
assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'rolagem horizontal na home');
await shot(m, '6-mobile-topo', { clip: { x: 0, y: 0, width: 390, height: 120 } });
await m.click('#conta-slot .fa-conta-btn'); await m.waitForSelector('.fa-dialog');
const cabe = await m.$eval('.fa-dialog', (e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth; });
assert.ok(cabe); await shot(m, '7-mobile-modal'); ok('janela de login cabe no celular');
await m.keyboard.press('Escape');
await m.close();

assert.deepEqual(erros, [], 'erros no navegador: ' + erros.join(' | ')); ok('sem erros de JavaScript no navegador');
await browser.close();
