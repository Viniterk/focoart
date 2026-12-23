// Teste no navegador (Chromium) do fluxo completo. Requer o servidor de teste rodando (node tests/devserver.mjs).
import fs from 'node:fs';
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:3100';
const TOKEN = process.env.SETUP_TOKEN || 'token-de-desenvolvimento-1234';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
const erros = [];
const nova = async (w = 1280, h = 900) => {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
  p.on('pageerror', (e) => erros.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') erros.push('console: ' + m.text()); });
  return p;
};
const shot = (p, n, full = true) => p.screenshot({ path: `/tmp/e2e-${n}.png`, fullPage: full });
const ok = (m) => console.log('  ✓', m);

// ---- Site: menu, modal e rodapé
let p = await nova(1280);
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
assert.ok(await p.$('.nav-links a[href="/certificados/"]'), 'item de menu'); ok('item "Certificados" no menu');
const altNav = (w) => p.evaluate(() => { const n = document.querySelector('#main-nav'); return [n.scrollWidth, n.clientWidth, n.getBoundingClientRect().height]; });
for (const w of [1280, 1024, 920]) { await p.setViewport({ width: w, height: 800 }); const [sw, cw, hh] = await altNav(); assert.ok(sw <= cw + 1 && hh < 80, `menu quebra em ${w}px (${sw}/${cw}, h=${hh})`); }
ok('menu não quebra em 1280/1024/920 px');
await p.setViewport({ width: 1100, height: 800 }); await p.screenshot({ path: '/tmp/e2e-home-nav.png', clip: { x: 0, y: 0, width: 1100, height: 120 } });
await p.evaluate(() => openModal('arte'));
assert.equal(await p.$eval('#modal-cert', (e) => getComputedStyle(e).display), 'block');
await p.evaluate(() => openModal('joias'));
assert.equal(await p.$eval('#modal-cert', (e) => getComputedStyle(e).display), 'none'); ok('botão de certificado só aparece no modal de Obras de Arte');
await p.evaluate(() => openModal('arte')); await p.screenshot({ path: '/tmp/e2e-modal.png' });
await p.close();

// ---- Configuração inicial (seguradora)
let r = await fetch(BASE + '/api/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ token: TOKEN, nome: 'Ana Seguradora', email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
assert.equal(r.status, 200); ok('setup criou banco e conta da seguradora');

// Gera um código de convite pela API (como o dono faria no painel).
const convite = async () => {
  const h = { 'content-type': 'application/json', origin: BASE };
  const l = await fetch(BASE + '/api/auth?action=login', { method: 'POST', headers: h, body: JSON.stringify({ email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
  const g = await fetch(BASE + '/api/convites', { method: 'POST', headers: { ...h, cookie: l.headers.get('set-cookie').split(';')[0] }, body: '{}' });
  return (await g.json()).codigo;
};
// ---- Segurado (desktop)
const seg = await nova(1280);
await seg.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' });
await shot(seg, 'auth');
await seg.click('[data-auth="criar"]');
await seg.type('#c-convite', await convite()); await seg.type('#c-nome', 'Maria da Silva'); await seg.type('#c-email', 'maria@exemplo.com'); await seg.type('#c-senha', 'senha12345');
await Promise.all([seg.waitForNavigation({ waitUntil: 'networkidle2' }), seg.click('#f-criar button[type=submit]')]);
await seg.waitForSelector('#v-app:not([hidden])'); ok('cadastro e login de segurado');
assert.equal(await seg.$eval('#segurado', (e) => e.value), 'Maria da Silva');

// importar arquivo (IA simulada)
fs.writeFileSync('/tmp/dados.csv', 'campo,valor\nsegurado,Ana\n');
const input = await seg.$('#arquivo'); await input.uploadFile('/tmp/dados.csv');
await seg.waitForFunction(() => document.querySelector('#imp-msg').textContent.includes('Preenchi'), { timeout: 15000 });
assert.equal(await seg.$eval('#segurado', (e) => e.value), 'Ana Souza Ltda');
assert.equal((await seg.$$('.obra')).length, 2);
assert.ok(await seg.$eval('#segurado', (e) => e.classList.contains('auto')));
assert.match(await seg.$eval('#total', (e) => e.textContent), /2\.400\.000,00/); ok('importação preencheu o formulário, destacou campos e somou o total');
await shot(seg, 'form-preenchido');

// validação: apaga um campo obrigatório e envia
await seg.$eval('#local', (e) => { e.value = ''; });
await seg.click('#enviar'); await seg.waitForSelector('[data-campo="local"].erro'); ok('erro de validação do servidor aparece no campo');
await seg.type('#local', 'Galeria Central, Centro, RJ');
await seg.click('#enviar'); await seg.waitForSelector('#confirmacao:not([hidden])');
const proto = await seg.$eval('#proto', (e) => e.textContent); assert.match(proto, /^[A-Z2-9]{6}$/); ok('envio gerou protocolo ' + proto);
await shot(seg, 'confirmacao');
await seg.click('#ver-minhas'); await seg.waitForSelector('#lista .item');
assert.match(await seg.$eval('#lista .tag', (e) => e.textContent), /pendente/); ok('"Minhas solicitações" mostra status pendente');

// ---- Seguradora
const sg = await nova(1280, 900);
await sg.goto(BASE + '/certificados/seguradora/', { waitUntil: 'networkidle2' });
await sg.type('#l-email', 'ana@seguradora.com'); await sg.type('#l-senha', 'senha-segura-123');
await Promise.all([sg.waitForNavigation({ waitUntil: 'networkidle2' }), sg.click('#f-login button[type=submit]')]);
await sg.waitForSelector('#lista .item'); ok('login da seguradora e fila de pendentes');
await shot(sg, 'seg-lista');
await sg.click('#lista .item'); await sg.waitForSelector('#det:not([hidden])');
await sg.waitForFunction(() => document.querySelector('#previa').dataset.alt, { timeout: 15000 });
assert.ok(await sg.$eval('#emitir', (e) => e.disabled), 'emitir deve estar bloqueado sem assinatura');
assert.ok(await sg.$eval('#sem-config', (e) => !e.hidden)); ok('emissão bloqueada sem signatário/assinatura');
await shot(sg, 'seg-detalhe-sem-config');

// configurações: logo + assinatura (upload) + textos
await sg.click('[data-aba="config"]');
fs.writeFileSync('/tmp/logo.png', Buffer.from(fs.readFileSync('/tmp/logo.b64', 'utf8').split(',')[1], 'base64'));
fs.writeFileSync('/tmp/sig.png', Buffer.from(fs.readFileSync('/tmp/sig.b64', 'utf8').split(',')[1], 'base64'));
await sg.type('#c-nome', 'Seguradora Exemplo S.A.'); await sg.type('#c-reg', 'CNPJ 00.000.000/0001-00 · SUSEP 15414.000000/2020-00'); await sg.type('#c-end', 'Av. Rio Branco, 100, Rio de Janeiro/RJ');
await sg.type('#c-signome', 'Carlos Alberto Mendes'); await sg.type('#c-sigcargo', 'Diretor Técnico'); await sg.type('#c-rod', 'Documento emitido eletronicamente.');
await (await sg.$('#logo-in')).uploadFile('/tmp/logo.png'); await (await sg.$('#sig-in')).uploadFile('/tmp/sig.png');
await sg.waitForSelector('#sig-prev:not([hidden])');
// também desenha com o mouse para testar o canvas
const box = await (await sg.$('#sig')).boundingBox(); await sg.mouse.move(box.x + 30, box.y + 60); await sg.mouse.down(); await sg.mouse.move(box.x + 120, box.y + 30, { steps: 5 }); await sg.mouse.up();
await sg.click('#salvar-cfg'); await sg.waitForFunction(() => document.querySelector('#cfg-msg').textContent.includes('Salvo'), { timeout: 10000 }); ok('configurações do modelo salvas (logo, assinatura desenhada)');
await shot(sg, 'seg-config');

// volta, abre, confere prévia e emite
await sg.click('[data-aba="lista"]'); await sg.waitForSelector('#lista .item'); await sg.click('#lista .item');
await sg.waitForFunction(() => !document.querySelector('#emitir').disabled && document.querySelector('#previa').dataset.alt, { timeout: 15000 });
await sg.screenshot({ path: '/tmp/e2e-seg-previa.png', fullPage: true });
await sg.click('#emitir'); await sg.waitForSelector('#confirma-emitir:not([hidden])'); await sg.click('#ce-sim');
await sg.waitForFunction(() => document.querySelector('#det-info').textContent.includes('Emitido em'), { timeout: 15000 });
assert.ok(await sg.$eval('#emitir', (e) => e.hidden)); ok('"Assinar e emitir" muda o status e trava');
await sg.waitForFunction(() => { const d = document.querySelector('#previa').contentDocument; return d && !d.body.textContent.includes('PRÉVIA'); }, { timeout: 15000 }); ok('marca de prévia some após a emissão');
await sg.screenshot({ path: '/tmp/e2e-seg-emitido.png', fullPage: true });

// PDF (seguradora)
const respPdf = sg.waitForResponse((x) => x.url().includes('format=pdf'), { timeout: 60000 });
await sg.click('#pdf'); const rp = await respPdf; assert.equal(rp.status(), 200); assert.equal(rp.headers()['content-type'], 'application/pdf'); ok('seguradora baixou o PDF');

// ---- Segurado vê emitido e baixa o PDF
await seg.click('#atualizar'); await seg.waitForFunction(() => document.querySelector('#lista .tag')?.textContent === 'emitido', { timeout: 10000 });
const rp2 = seg.waitForResponse((x) => x.url().includes('format=pdf'), { timeout: 60000 });
await seg.click('#lista .btn'); const r2 = await rp2; assert.equal(r2.status(), 200); ok('segurado vê "emitido" e baixa o PDF');
await shot(seg, 'minhas-emitido');

// segurado NÃO entra na área da seguradora
await seg.goto(BASE + '/certificados/seguradora/', { waitUntil: 'networkidle2' });
assert.ok(await seg.$('#v-negado:not([hidden])')); ok('segurado é barrado na área da seguradora');
await seg.close(); await sg.close();

// ---- Mobile
const mob = await nova(390, 844);
await mob.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' }); await shot(mob, 'm-auth');
await mob.type('#e-email', 'maria@exemplo.com'); await mob.type('#e-senha', 'senha12345');
await Promise.all([mob.waitForNavigation({ waitUntil: 'networkidle2' }), mob.click('#f-entrar button[type=submit]')]);
await mob.waitForSelector('#v-app:not([hidden])'); await shot(mob, 'm-form');
const overflow = await mob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(overflow <= 1, 'rolagem horizontal no celular: ' + overflow); ok('formulário sem rolagem horizontal no celular');
await mob.close();
const mob2 = await nova(390, 844);
await mob2.goto(BASE + '/certificados/seguradora/', { waitUntil: 'networkidle2' });
await mob2.type('#l-email', 'ana@seguradora.com'); await mob2.type('#l-senha', 'senha-segura-123');
await Promise.all([mob2.waitForNavigation({ waitUntil: 'networkidle2' }), mob2.click('#f-login button[type=submit]')]);
await mob2.waitForSelector('#lista .vazio, #lista .item'); await mob2.select('#filtro', ''); await mob2.waitForSelector('#lista .item'); await mob2.click('#lista .item');
await mob2.waitForFunction(() => document.querySelector('#previa').dataset.alt, { timeout: 15000 }); await sleep(300); await shot(mob2, 'm-seg-detalhe');
const ov2 = await mob2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(ov2 <= 1, 'rolagem horizontal (seguradora): ' + ov2); ok('prévia A4 se ajusta ao celular');
await mob2.close();

await browser.close();
const reais = erros.filter((e) => !/fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|ERR_|net::|Failed to load resource/.test(e));
if (reais.length) { console.error('Erros no console do navegador:\n', reais.join('\n')); process.exitCode = 1; } else ok('sem erros de JavaScript no navegador');
