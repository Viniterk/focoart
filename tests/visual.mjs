// Gera PDFs de exemplo (1 página e várias páginas) para conferir o layout a olho.
// Uso: node tests/visual.mjs  → grava em /tmp/visual-*.pdf
import fs from 'node:fs';
import { htmlCertificado } from '../api/_lib/certificate.js';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
const cfg = { nome: 'Seguradora Exemplo S.A.', reg: 'CNPJ 00.000.000/0001-00 · SUSEP 15414.000000/2020-00', end: 'Av. Rio Branco, 100, Centro, Rio de Janeiro/RJ · (21) 3000-0000',
  sigNome: 'Carlos Alberto Mendes', sigCargo: 'Diretor Técnico', logo: fs.readFileSync('/tmp/logo.b64', 'utf8'), assinatura: fs.readFileSync('/tmp/sig.b64', 'utf8'),
  cob: '', rod: 'Seguradora Exemplo S.A. · Autorizada a funcionar pela SUSEP · Documento emitido eletronicamente.' };
const base = { protocolo: 'K7M2QX', status: 'emitido', emitido_em: new Date('2026-12-10T15:00:00Z'), segurado_nome: 'Maria da Silva Albuquerque', segurado_doc: '123.456.789-00',
  segurado_endereco: 'Rua das Laranjeiras, 250, apto 301, Laranjeiras, Rio de Janeiro/RJ', beneficiario: 'Museu de Arte Moderna', apolice: '2026.0001234', finalidade: 'Exposição',
  vigencia_inicio: '2026-01-10', vigencia_fim: '2026-12-31', local_risco: 'Galeria Central, Av. Atlântica, 1200, Copacabana, Rio de Janeiro/RJ', observacoes: 'Obras acompanhadas de laudo de avaliação.' };
const obra = (i) => ({ titulo: `Paisagem com figuras nº ${i}`, artista: 'Cândido Portinari', ano: '19' + (40 + i), tecnica: 'Óleo sobre tela', dimensoes: '50 x 70 x 3 cm', valor: 150000 + i * 1000 });
const casos = { curto: 3, medio: 8, longo: 30 };
const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: 'shell' });
for (const [nome, n] of Object.entries(casos)) {
  const obras = Array.from({ length: n }, (_, i) => obra(i + 1));
  const html = htmlCertificado({ ...base, valor_total: obras.reduce((a, o) => a + o.valor, 0) }, obras, cfg);
  const page = await browser.newPage(); await page.setContent(html, { waitUntil: 'load' }); await page.evaluateHandle('document.fonts.ready');
  fs.writeFileSync(`/tmp/visual-${nome}.pdf`, await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font-size:8px;color:#6b7585;text-align:center;font-family:Georgia,serif;">CERT-2026-K7M2QX · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' }));
  if (nome === 'curto') { fs.writeFileSync('/tmp/visual-curto.html', html); }
  await page.close();
}
// Prévia (pendente) com marca d'água
const obras = [obra(1), obra(2)];
const page = await browser.newPage();
await page.setContent(htmlCertificado({ ...base, status: 'pendente', emitido_em: null, valor_total: 301000 }, obras, cfg), { waitUntil: 'load' });
fs.writeFileSync('/tmp/visual-previa.pdf', await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font-size:8px;color:#6b7585;text-align:center;font-family:Georgia,serif;">CERT-2026-K7M2QX · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' }));
// Pré-visualização na tela (largura A4 em px) para comparar com o PDF
await page.setViewport({ width: 794, height: 1123 });
await page.setContent(htmlCertificado({ ...base, valor_total: 301000 }, obras, cfg), { waitUntil: 'load' });
await page.screenshot({ path: '/tmp/visual-tela.png', fullPage: true });
await browser.close();
