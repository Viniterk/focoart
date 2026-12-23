// Teste no navegador: seguradora cria campos extras, cliente preenche, PDF/detalhe mostram.
// Requer servidor de teste com banco limpo (node tests/devserver.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const post = (c, corpo, cookie) => fetch(BASE + c, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(corpo) });
assert.equal((await post('/api/setup', { token: TOKEN, nome: 'Ana Seguradora', email: 'ana@seguradora.com', senha: 'senha-segura-123' })).status, 200);

// ---------- Seguradora cria os campos ----------
const s = await nova();
await s.goto(BASE + '/certificados/seguradora/', { waitUntil: 'networkidle2' });
await s.type('#l-email', 'ana@seguradora.com'); await s.type('#l-senha', 'senha-segura-123');
await s.click('#f-login button[type=submit]');
await s.waitForSelector('#v-app:not([hidden])');
await s.click('[data-aba=config]');
await s.waitForSelector('#add-campo');
assert.match(await s.$eval('#campos-lista', (e) => e.textContent), /Nenhum campo extra/); ok('config começa sem campos extras');
await s.click('#add-campo');
await s.type('#campos-lista .cx:nth-child(1) input[maxlength="80"]', 'Nº do contrato');
await s.click('#campos-lista .cx:nth-child(1) .marcas label:nth-child(1) input'); // obrigatório
await s.click('#add-campo');
await s.type('#campos-lista .cx:nth-child(2) input[maxlength="80"]', 'Tipo de guarda');
await s.select('#campos-lista .cx:nth-child(2) select', 'select');
await s.waitForSelector('#campos-lista .cx:nth-child(2) .opcoes input');
await s.type('#campos-lista .cx:nth-child(2) .opcoes input', 'Reserva técnica, Cofre');
await s.click('#add-campo');
await s.type('#campos-lista .cx:nth-child(3) input[maxlength="80"]', 'Observação interna');
await s.select('#campos-lista .cx:nth-child(3) select', 'textarea');
await s.click('#campos-lista .cx:nth-child(3) .marcas label:nth-child(2) input'); // tira do PDF
ok('criou 3 campos (texto obrigatório, lista, texto longo interno)');
// reordenar: sobe o 3º
await s.click('#campos-lista .cx:nth-child(3) .acoes button:nth-child(1)');
assert.equal(await s.$eval('#campos-lista .cx:nth-child(2) input[maxlength="80"]', (e) => e.value), 'Observação interna'); ok('botão ↑ reordena');
await s.click('#campos-lista .cx:nth-child(2) .acoes button:nth-child(2)'); // volta
// remover e recriar um campo para testar o Remover
await s.click('#add-campo');
await s.type('#campos-lista .cx:nth-child(4) input[maxlength="80"]', 'Descartar');
await s.click('#campos-lista .cx:nth-child(4) .acoes button:nth-child(3)');
assert.equal((await s.$$('#campos-lista .cx')).length, 3); ok('Remover apaga o campo');
// sem nome = erro amigável
await s.click('#add-campo');
await s.click('#salvar-cfg');
await s.waitForFunction(() => /informe o nome do campo/.test(document.querySelector('#cfg-msg').textContent), { timeout: 8000 });
ok('campo sem nome mostra erro claro ao salvar');
await s.click('#campos-lista .cx:nth-child(4) .acoes button:nth-child(3)');
await s.type('#c-signome', 'Carlos Alberto'); await s.type('#c-nome', 'Seguradora Teste');
// assinatura (imagem enviada)
fs.writeFileSync('/tmp/sig-campos.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
await (await s.$('#sig-in')).uploadFile('/tmp/sig-campos.png');
await s.waitForSelector('#sig-prev:not([hidden])');
await s.click('#salvar-cfg');
await s.waitForFunction(() => /Salvo ✔/.test(document.querySelector('#cfg-msg').textContent), { timeout: 8000 });
ok('configuração com campos extras salva');
await s.reload({ waitUntil: 'networkidle2' }); await s.click('[data-aba=config]');
await s.waitForSelector('#campos-lista .cx');
assert.equal((await s.$$('#campos-lista .cx')).length, 3);
assert.equal(await s.$eval('#campos-lista .cx:nth-child(1) .marcas label:nth-child(1) input', (e) => e.checked), true);
assert.equal(await s.$eval('#campos-lista .cx:nth-child(2) .opcoes input', (e) => e.value), 'Reserva técnica, Cofre'); ok('campos persistem depois de recarregar');

// Gera um código de convite pela API (como o dono faria no painel).
const convite = async () => {
  const h = { 'content-type': 'application/json', origin: BASE };
  const l = await fetch(BASE + '/api/auth?action=login', { method: 'POST', headers: h, body: JSON.stringify({ email: 'ana@seguradora.com', senha: 'senha-segura-123' }) });
  const g = await fetch(BASE + '/api/convites', { method: 'POST', headers: { ...h, cookie: l.headers.get('set-cookie').split(';')[0] }, body: '{}' });
  return (await g.json()).codigo;
};
// ---------- Cliente preenche ----------
const c = await nova();
await c.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' });
await c.click('[data-auth=criar]');
await c.type('#c-convite', await convite()); await c.type('#c-nome', 'Maria Teste'); await c.type('#c-email', 'maria@exemplo.com'); await c.type('#c-senha', 'Teste@2026abc');
await c.click('#f-criar button[type=submit]');
await c.waitForSelector('#v-app:not([hidden])');
await c.waitForSelector('#extras-card:not([hidden])'); ok('cliente vê o cartão "Informações adicionais"');
const rotulos = await c.$$eval('#extras .campo label', (ls) => ls.map((l) => l.textContent.trim()));
assert.deepEqual(rotulos, ['Nº do contrato *', 'Tipo de guarda', 'Observação interna']); ok('rótulos e ordem corretos, obrigatório com *');
const opts = await c.$$eval('#extras select option', (o) => o.map((x) => x.textContent));
assert.deepEqual(opts, ['Selecione…', 'Reserva técnica', 'Cofre']); ok('lista de opções montada');
await c.type('#doc', '123.456.789-00'); await c.type('#endereco', 'Rua A, 10');
await c.$eval('#ini', (e) => { e.value = '2026-01-01'; }); await c.$eval('#fim', (e) => { e.value = '2026-12-31'; }); await c.type('#local', 'Galeria X');
await c.type('#obras .obra [data-k=titulo]', 'Paisagem'); await c.type('#obras .obra [data-k=artista]', 'J. Pintor'); await c.type('#obras .obra [data-k=valor]', '1000');
await c.click('#enviar');
await c.waitForSelector('#extras .campo.erro .msg-campo'); 
assert.match(await c.$eval('#extras .campo.erro .msg-campo', (e) => e.textContent), /Preencha/); ok('campo extra obrigatório vazio bloqueia o envio e mostra o erro no campo');
await c.type('[data-extra]', 'CT-77/2026'); // primeiro extra
await c.select('#extras select', 'Cofre');
await c.type('#extras textarea', '<img src=x onerror=alert(1)> nota');
await c.click('#enviar');
await c.waitForSelector('#confirmacao:not([hidden])', { timeout: 8000 }).catch(async (e) => { console.log('MSG:', await c.$eval('#msg', (x) => x.textContent), '| erros:', JSON.stringify(await c.$$eval('.campo.erro', (l) => l.map((x) => x.dataset.campo + ':' + x.querySelector('.msg-campo')?.textContent))), await c.$eval('#obras-erro', (x) => x.textContent)); throw e; });
const proto = await c.$eval('#proto', (e) => e.textContent); ok('solicitação enviada com extras, protocolo ' + proto);

// ---------- Seguradora vê e emite ----------
await s.click('[data-aba=lista]');
await s.waitForSelector('#lista .item');
await s.click('#lista .item');
await s.waitForSelector('#det:not([hidden])');
await s.waitForSelector('#det-extras:not([hidden])');
const dts = await s.$$eval('#det-extras-lista dt', (e) => e.map((x) => x.textContent));
assert.deepEqual(dts, ['Nº do contrato', 'Tipo de guarda', 'Observação interna']);
assert.match(await s.$eval('#det-extras-lista', (e) => e.textContent), /Só interno/);
assert.ok((await s.$eval('#det-extras-lista', (e) => e.innerHTML)).includes('&lt;img'), 'HTML do cliente aparece como texto'); ok('seguradora vê todos os extras no detalhe (HTML escapado)');
await s.waitForFunction(() => { try { return document.querySelector('#previa').contentDocument.body.innerText.toLowerCase().includes('informações adicionais'); } catch { return false; } }, { timeout: 8000 });
const prev = await s.$eval('#previa', (f) => f.contentDocument.body.innerText);
assert.ok(prev.includes('Nº do contrato') && prev.includes('CT-77/2026') && prev.includes('Cofre'));
assert.ok(!prev.includes('Observação interna') && !prev.includes('nota')); ok('prévia do certificado mostra só os extras marcados para o PDF');
await s.screenshot({ path: '/tmp/campos-1-detalhe.png', fullPage: true });
await s.evaluate(() => window.scrollTo(0, 0)); await s.$eval('#emitir', (e) => e.click()); await s.waitForSelector('#ce-sim', { visible: true }); await s.$eval('#ce-sim', (e) => e.click());
await s.waitForFunction(() => /Certificado emitido/.test(document.querySelector('#det-msg').textContent), { timeout: 8000 });
ok('emitiu com campos extras');

// ---------- Mobile: formulário do cliente ----------
const m = await nova(390, 844);
await m.goto(BASE + '/certificados/', { waitUntil: 'networkidle2' });
await m.type('#e-email', 'maria@exemplo.com'); await m.type('#e-senha', 'Teste@2026abc');
await m.click('#f-entrar button[type=submit]');
await m.waitForSelector('#extras-card:not([hidden])');
const sem = await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
assert.ok(sem, 'sem rolagem horizontal'); ok('formulário com extras cabe no celular');
await (await m.$('#extras-card')).screenshot({ path: '/tmp/campos-2-mobile.png' });
await s.evaluate(() => window.scrollTo(0, 0));
await s.click('#voltar'); await s.click('[data-aba=config]'); await s.waitForSelector('#campos-lista .cx');
await (await s.$('#campos-lista')).screenshot({ path: '/tmp/campos-3-config.png' });

assert.deepEqual(erros, [], 'erros no navegador: ' + erros.join(' | ')); ok('sem erros de JavaScript no navegador');
await browser.close();
