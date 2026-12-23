import crypto from 'node:crypto';
import { q } from './_lib/db.js';
import { handler, send, metodo, query, jsonBody, mesmaOrigem, HttpError, ip } from './_lib/http.js';
import {
  hashSenha, confereSenha, confereSenhaFalsa, setCookieSessao, limpaCookieSessao,
  usuarioAtual, revogaSessoes, exigeDentroDoLimite, registraLimite
} from './_lib/auth.js';
import { txt, emailValido } from './_lib/validate.js';
import { googleClientId, verificaIdToken } from './_lib/google.js';
import { garanteMigracoes } from './_lib/migra.js';
import { normalizaCodigo, hashCodigo, SQL_CRIA_COM_CONVITE } from './_lib/convites.js';

const publico = (u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel });

const PRECISA = 'Para criar uma conta é preciso um código de convite. Peça à Foco Art Seguros.';
const INVALIDO = 'Código de convite inválido, já usado ou vencido. Peça um novo à Foco Art Seguros.';
// Sem um código com formato válido não há cadastro. Tentativas erradas são limitadas por IP.
async function exigeConvite(codigo, meuIp) {
  await exigeDentroDoLimite(`conv:${meuIp}`, 10, 15);
  if (!codigo) throw new HttpError(403, PRECISA, { precisaConvite: true });
  if (!normalizaCodigo(codigo)) await recusaConvite(meuIp);
}
async function recusaConvite(meuIp) {
  await registraLimite(`conv:${meuIp}`);
  throw new HttpError(403, INVALIDO, { precisaConvite: true });
}

export default handler(async (req, res) => {
  const { action } = query(req);

  if (action === 'me') {
    metodo(req, 'GET');
    const u = await usuarioAtual(req);
    return send(res, 200, { usuario: u ? publico(u) : null });
  }

  // O Client ID da Google é público (vai no navegador). Sem ele, o botão "Entrar com Google" nem aparece.
  if (action === 'config') {
    metodo(req, 'GET');
    return send(res, 200, { google: googleClientId() || null });
  }

  metodo(req, 'POST');
  mesmaOrigem(req);

  if (action === 'logout') {
    const atual = await usuarioAtual(req);
    if (atual) await revogaSessoes(atual.id);
    limpaCookieSessao(res);
    return send(res, 200, { ok: true });
  }

  const b = jsonBody(req);
  const email = txt(b.email, 254).toLowerCase();
  const senha = typeof b.senha === 'string' ? b.senha : '';
  const meuIp = ip(req);

  if (action === 'trocar-email') {
    const atual = await usuarioAtual(req);
    if (!atual) throw new HttpError(401, 'Faça login novamente.');
    if (atual.papel !== 'seguradora') throw new HttpError(403, 'Sem permissão.');
    const novo = txt(b.novoEmail, 254).toLowerCase();
    if (!emailValido(novo)) throw new HttpError(400, 'Informe um e-mail válido.');
    await exigeDentroDoLimite(`troca:${atual.id}`, 6, 15);
    const [u] = await q('select senha_hash from usuarios where id = $1', [atual.id]);
    if (!u?.senha_hash || !(await confereSenha(senha, u.senha_hash))) {
      await registraLimite(`troca:${atual.id}`);
      throw new HttpError(403, 'Senha atual incorreta.');
    }
    let r;
    try {
      // sessao_v + 1 derruba as sessões abertas com o e-mail antigo; esta recebe um cookie novo abaixo.
      r = await q('update usuarios set email = $2, sessao_v = sessao_v + 1 where id = $1 returning id, email, nome, papel, sessao_v', [atual.id, novo]);
    } catch (e) {
      if (e && e.code === '23505') throw new HttpError(409, 'Este e-mail já pertence a outra conta.');
      throw e;
    }
    setCookieSessao(res, r[0].id, r[0].sessao_v);
    return send(res, 200, { usuario: publico(r[0]) });
  }

  if (action === 'google') {
    if (!googleClientId()) throw new HttpError(404, 'Login com Google não está ativado.');
    await exigeDentroDoLimite(`google:${meuIp}`, 30, 15);
    await registraLimite(`google:${meuIp}`);
    const g = await verificaIdToken(b.credential);
    await garanteMigracoes();
    const COLS = 'id, email, nome, papel, senha_hash, sessao_v, google_sub, email_verificado';
    let u = (await q(`select ${COLS} from usuarios where google_sub = $1`, [g.sub]))[0];
    let novo = false;
    if (!u) {
      u = (await q(`select ${COLS} from usuarios where email = $1`, [g.email]))[0];
      if (u) {
        // A conta da seguradora nunca entra por Google: continua só com e-mail e senha.
        if (u.papel !== 'segurado') throw new HttpError(403, 'Contas da seguradora entram com e-mail e senha.');
        if (u.google_sub && u.google_sub !== g.sub) throw new HttpError(409, 'Este e-mail já está vinculado a outra conta Google.');
        // Vincula. Se a conta foi criada com senha e o e-mail nunca foi verificado, a senha antiga é DESATIVADA e as
        // sessões antigas são derrubadas: assim ninguém que tenha cadastrado o e-mail de outra pessoa mantém acesso.
        const apagaSenha = !u.email_verificado;
        u = (await q(
          `update usuarios set google_sub = $2, email_verificado = true,
                  senha_hash = case when $3::boolean then null else senha_hash end,
                  sessao_v = case when $3::boolean then sessao_v + 1 else sessao_v end
           where id = $1 returning ${COLS}`, [u.id, g.sub, apagaSenha]))[0];
      } else {
        const id = crypto.randomUUID();
        const nome = g.nome || g.email.split('@')[0];
        const convite = txt(b.convite, 40);
        await exigeConvite(convite, meuIp);
        try {
          u = (await q(
            SQL_CRIA_COM_CONVITE('id, email, nome, senha_hash, papel, email_verificado, google_sub',
              `$1::uuid, $3, $4, null, 'segurado', true, $5`, COLS),
            [id, hashCodigo(convite), g.email, nome, g.sub]))[0];
          novo = Boolean(u);
          if (!u) await recusaConvite(meuIp);
        } catch (e) {
          if (!(e && e.code === '23505')) throw e;
          u = (await q(`select ${COLS} from usuarios where google_sub = $1 or email = $2`, [g.sub, g.email]))[0]; // corrida entre duas janelas
          if (!u || u.papel !== 'segurado') throw new HttpError(409, 'Não foi possível concluir o login. Tente novamente.');
        }
      }
    }
    setCookieSessao(res, u.id, u.sessao_v);
    return send(res, novo ? 201 : 200, { usuario: publico(u) });
  }

  if (action === 'register') {
    const nome = txt(b.nome, 150);
    if (!nome) throw new HttpError(400, 'Informe seu nome.');
    if (!emailValido(email)) throw new HttpError(400, 'Informe um e-mail válido.');
    if (senha.length < 8 || senha.length > 200) throw new HttpError(400, 'A senha deve ter de 8 a 200 caracteres.');
    await exigeDentroDoLimite(`reg:${meuIp}`, 10, 60, 'Muitos cadastros deste endereço. Tente mais tarde.');
    await registraLimite(`reg:${meuIp}`);
    await garanteMigracoes();
    const convite = txt(b.convite, 40);
    await exigeConvite(convite, meuIp);
    const id = crypto.randomUUID();
    let criado;
    try {
      // Cadastro público SEMPRE cria perfil "segurado". Perfil "seguradora" só via /api/setup.
      criado = await q(SQL_CRIA_COM_CONVITE('id, email, nome, senha_hash, papel', `$1::uuid, $3, $4, $5, 'segurado'`, 'id'),
        [id, hashCodigo(convite), email, nome, await hashSenha(senha)]);
    } catch (e) {
      if (e && e.code === '23505') throw new HttpError(409, 'Este e-mail já está cadastrado. Use "Entrar".');
      throw e;
    }
    if (!criado.length) await recusaConvite(meuIp);
    setCookieSessao(res, id);
    return send(res, 201, { usuario: { id, nome, email, papel: 'segurado' } });
  }

  if (action === 'login') {
    await exigeDentroDoLimite(`login:${email}`, 8, 15);
    await exigeDentroDoLimite(`loginip:${meuIp}`, 40, 15);
    const rows = email ? await q('select id, email, nome, papel, senha_hash, sessao_v from usuarios where email = $1', [email]) : [];
    const u = rows[0];
    if (u && !u.senha_hash) { // conta criada com Google (sem senha)
      await confereSenhaFalsa(senha);
      await registraLimite(`login:${email}`);
      throw new HttpError(401, 'Esta conta usa o login com Google. Clique em "Continuar com o Google".');
    }
    const ok = u && u.senha_hash ? await confereSenha(senha, u.senha_hash) : (await confereSenhaFalsa(senha), false);
    if (!ok) {
      await registraLimite(`login:${email}`);
      await registraLimite(`loginip:${meuIp}`);
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }
    setCookieSessao(res, u.id, u.sessao_v);
    return send(res, 200, { usuario: publico(u) });
  }

  throw new HttpError(404, 'Ação desconhecida.');
});
