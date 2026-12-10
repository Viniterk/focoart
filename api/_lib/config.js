import { q } from './db.js';

export async function carregaConfig() {
  const r = await q('select dados from config_seguradora where id = 1');
  const d = (r[0] && r[0].dados) || {};
  return {
    nome: '', reg: '', end: '', sigNome: '', sigCargo: '', cob: '', rod: '', logo: '', assinatura: '', ...d
  };
}

// A emissão só é permitida com signatário E assinatura cadastrados.
export const prontoParaEmitir = (c) => Boolean(c.sigNome && c.assinatura);
