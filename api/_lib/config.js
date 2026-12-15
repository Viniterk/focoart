import { q } from './db.js';

export async function carregaConfig() {
  const r = await q('select dados from config_seguradora where id = 1');
  const d = (r[0] && r[0].dados) || {};
  const cfg = {
    nome: '', reg: '', end: '', sigNome: '', sigCargo: '', cob: '', rod: '', logo: '', assinatura: '', campos: [], ...d
  };
  if (!Array.isArray(cfg.campos)) cfg.campos = [];
  return cfg;
}

// A emissão só é permitida com signatário E assinatura cadastrados.
export const prontoParaEmitir = (c) => Boolean(c.sigNome && c.assinatura);
