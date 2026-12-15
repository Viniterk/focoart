import { q } from './_lib/db.js';
import { handler, send, metodo, jsonBody, query, mesmaOrigem, HttpError } from './_lib/http.js';
import { exigeUsuario } from './_lib/auth.js';
import { validaConfig, COBERTURA_PADRAO } from './_lib/validate.js';
import { carregaConfig, prontoParaEmitir } from './_lib/config.js';

export default handler(async (req, res) => {
  // Qualquer usuário logado pode ler SÓ a lista de campos extras (para montar o formulário).
  if (req.method === 'GET' && query(req).publico) {
    await exigeUsuario(req);
    const c = await carregaConfig();
    return send(res, 200, { campos: c.campos });
  }
  await exigeUsuario(req, 'seguradora');

  if (req.method === 'GET') {
    const c = await carregaConfig();
    return send(res, 200, { config: { ...c, cob: c.cob || COBERTURA_PADRAO }, prontoParaEmitir: prontoParaEmitir(c) });
  }

  metodo(req, 'PUT', 'POST');
  mesmaOrigem(req);
  const corpo = jsonBody(req);
  // Cliente antigo que não envia "campos": mantém os que já existem em vez de apagar.
  if (corpo.campos === undefined) corpo.campos = (await carregaConfig()).campos;
  const v = validaConfig(corpo);
  if (!v.ok) throw new HttpError(400, 'Confira os campos.', { erros: v.erros });
  await q(
    `insert into config_seguradora (id, dados, atualizado_em) values (1, $1::jsonb, now())
     on conflict (id) do update set dados = excluded.dados, atualizado_em = now()`,
    [JSON.stringify(v.config)]);
  return send(res, 200, { ok: true, prontoParaEmitir: prontoParaEmitir(v.config) });
});
