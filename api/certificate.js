import { handler, send, metodo, query, HttpError } from './_lib/http.js';
import { exigeUsuario, exigeDentroDoLimite, registraLimite } from './_lib/auth.js';
import { carregaSolicitacao } from './_lib/solicitacoes.js';
import { carregaConfig } from './_lib/config.js';
import { htmlCertificado, numeroCertificado, esc } from './_lib/certificate.js';

// Gera o PDF a partir do MESMO HTML da pré-visualização (garante que ficam idênticos).
async function htmlParaPdf(html, numero) {
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([
    import('@sparticuz/chromium'), import('puppeteer-core')
  ]);
  const browser = await puppeteer.launch({
    args: chromium.args,
    executablePath: await chromium.executablePath(),
    headless: 'shell'
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    // Defesa extra: o certificado só usa imagens "data:" embutidas. Qualquer outra requisição é bloqueada.
    await page.setRequestInterception(true);
    page.on('request', (r) => (/^(data:|about:)/.test(r.url()) ? r.continue() : r.abort()));
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluateHandle('document.fonts.ready');
    // Rodapé de página (fica na margem inferior): identifica cada folha, com "Página X de Y".
    const estilo = 'width:100%;font-size:8px;color:#6b7585;text-align:center;font-family:Georgia,serif;';
    return await page.pdf({
      format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="${estilo}">${esc(numero)} · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>`
    });
  } finally {
    await browser.close();
  }
}

export default handler(async (req, res) => {
  metodo(req, 'GET');
  const u = await exigeUsuario(req);
  const { id, format } = query(req);
  const { s, obras } = await carregaSolicitacao(id, u, { comConfig: true });

  // Segurado só acessa o certificado depois de emitido. A seguradora vê a prévia a qualquer momento.
  if (u.papel !== 'seguradora' && s.status !== 'emitido') {
    throw new HttpError(403, 'O certificado ainda não foi emitido.');
  }

  // Emitido = usa o "retrato" do modelo gravado na emissão (o conteúdo fica travado).
  const cfg = s.status === 'emitido' && s.config_emissao ? s.config_emissao : await carregaConfig();
  const html = htmlCertificado(s, obras, cfg);

  if (format === 'pdf') {
    // Gerar PDF é a operação mais pesada: limite por usuário para evitar abuso e custo.
    await exigeDentroDoLimite(`pdf:${u.id}`, 40, 60, 'Muitos PDFs em pouco tempo. Aguarde alguns minutos.');
    await registraLimite(`pdf:${u.id}`);
    const pdf = await htmlParaPdf(html, numeroCertificado(s));
    return send(res, 200, pdf, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Certificado-${s.protocolo}.pdf"`
    });
  }

  return send(res, 200, html, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'",
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer'
  });
});
