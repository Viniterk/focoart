import { q } from './db.js';

// Migrações leves e idempotentes, executadas sozinhas na primeira requisição de cada instância.
// Assim, quem já tem o banco criado não precisa rodar SQL à mão ao atualizar o site.
let feito = null;
export function garanteMigracoes() {
  if (!feito) {
    feito = q(`alter table solicitacoes add column if not exists extras jsonb not null default '[]'::jsonb`)
      .catch((e) => { feito = null; throw e; });
  }
  return feito;
}
