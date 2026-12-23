// Teste no navegador do formulário de cotação. Requer: node tests/devserver.mjs
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:3100';
const ok = (m) => console.log('  ✓', m);
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
const erros = [];
const p = await browser.newPage(); await p.setViewport({ width: 1280, height: 900 });
let resposta = null; let enviado = null;
await p.setRequestInterception(true);
p.on('request', (r) => {
  if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(r.url())) return r.abort();
  if (r.url().endsWith('/api/quote') && resposta) { enviado = JSON.parse(r.postData()); return r.respond({ status: resposta.status, contentType: 'application/json', body: JSON.stringify(resposta.body) }); }
  r.continue();
});
p.on('pageerror', (e) => erros.push(e.message));
await p.goto(BASE + '/', { waitUntil: 'networkidle2' }).catch(() => {});
const opcoes = await p.$$eval('#f-valor option', (o) => o.map((x) => x.textContent));
assert.ok(opcoes.includes('Prefiro não informar ainda')); ok('opção "Prefiro não informar ainda"');
const preenche = async () => {
  await p.evaluate(() => {
    document.querySelector('.pill').click();
    document.getElementById('f-nome').value = 'Carla'; document.getElementById('f-email').value = 'carla@cliente.com';
    document.getElementById('f-valor').value = 'Prefiro não informar ainda';
    document.getElementById('submit-btn').click();
  });
};
resposta = { status: 502, body: { erro: 'Não conseguimos enviar agora. Fale com a gente pelo WhatsApp.' } };
await preenche();
await p.waitForFunction(() => document.getElementById('quote-msg').style.display === 'block');
assert.equal(await p.$eval('#f-nome', (e) => e.value), 'Carla'); ok('se o envio falhar, avisa e mantém o que a pessoa digitou');
resposta = { status: 200, body: { ok: true } };
await preenche();
await p.waitForFunction(() => /Solicitação recebida/.test(document.getElementById('submit-btn').textContent));
assert.equal(enviado.segmento, 'Obras de Arte'); assert.equal(enviado.valor, 'Prefiro não informar ainda'); assert.equal(enviado.email, 'carla@cliente.com'); ok('envia os dados ao servidor e só então confirma');
await browser.close();
assert.deepEqual(erros, []);
console.log('\nOK — cotação (navegador)');
