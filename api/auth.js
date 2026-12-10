import crypto from 'node:crypto';
import { q } from './_lib/db.js';
import { handler, send, metodo, query, jsonBody, mesmaOrigem, HttpError, ip } from './_lib/http.js';
import {
  hashSenha, confereSenha, confereSenhaFalsa, setCookieSessao, limpaCookieSessao,
  usuarioAtual, exigeDentroDoLimite, registraLimite
} from './_lib/auth.js';
import { txt, emailValido } from './_lib/validate.js';

const publico = (u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel });

export default handler(async (req, res) => {
  const { action } = query(req);

  if (action === 'me') {
    metodo(req, 'GET');
    const u = await usuarioAtual(req);
    return send(res, 200, { usuario: u ? publico(u) : null });
  }

  metodo(req, 'POST');
  mesmaOrigem(req);

  if (action === 'logout') {
    limpaCookieSessao(res);
    return send(res, 200, { ok: true });
  }

  const b = jsonBody(req);
  const email = txt(b.email, 254).toLowerCase();
  const senha = typeof b.senha === 'string' ? b.senha : '';
  const meuIp = ip(req);

  if (action === 'register') {
    const nome = txt(b.nome, 150);
    if (!nome) throw new HttpError(400, 'Informe seu nome.');
    if (!emailValido(email)) throw new HttpError(400, 'Informe um e-mail válido.');
    if (senha.length < 8 || senha.length > 200) throw new HttpError(400, 'A senha deve ter de 8 a 200 caracteres.');
    await exigeDentroDoLimite(`reg:${meuIp}`, 10, 60, 'Muitos cadastros deste endereço. Tente mais tarde.');
    await registraLimite(`reg:${meuIp}`);
    const id = crypto.randomUUID();
    try {
      // Cadastro público SEMPRE cria perfil "segurado". Perfil "seguradora" só via /api/setup.
      await q(`insert into usuarios (id, email, nome, senha_hash, papel) values ($1,$2,$3,$4,'segurado')`,
        [id, email, nome, await hashSenha(senha)]);
    } catch (e) {
      if (e && e.code === '23505') throw new HttpError(409, 'Este e-mail já está cadastrado. Use "Entrar".');
      throw e;
    }
    setCookieSessao(res, id);
    return send(res, 201, { usuario: { id, nome, email, papel: 'segurado' } });
  }

  if (action === 'login') {
    await exigeDentroDoLimite(`login:${email}`, 8, 15);
    await exigeDentroDoLimite(`loginip:${meuIp}`, 40, 15);
    const rows = email ? await q('select id, email, nome, papel, senha_hash from usuarios where email = $1', [email]) : [];
    const u = rows[0];
    const ok = u ? await confereSenha(senha, u.senha_hash) : (await confereSenhaFalsa(senha), false);
    if (!ok) {
      await registraLimite(`login:${email}`);
      await registraLimite(`loginip:${meuIp}`);
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }
    setCookieSessao(res, u.id);
    return send(res, 200, { usuario: publico(u) });
  }

  throw new HttpError(404, 'Ação desconhecida.');
});
