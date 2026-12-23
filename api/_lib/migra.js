import { q } from './db.js';

// Migrações leves e idempotentes, executadas sozinhas na primeira requisição de cada instância.
// Assim, quem já tem o banco criado não precisa rodar SQL à mão ao atualizar o site.
const PASSOS = [
  `alter table solicitacoes add column if not exists extras jsonb not null default '[]'::jsonb`,
  `alter table usuarios alter column senha_hash drop not null`,
  `alter table usuarios add column if not exists sessao_v integer not null default 0`,
  `alter table usuarios add column if not exists email_verificado boolean not null default false`,
  `alter table usuarios add column if not exists google_sub text`,
  `create unique index if not exists usuarios_google_sub_idx on usuarios (google_sub)`,
  `create table if not exists convites (
    id uuid primary key,
    codigo_hash text not null unique,
    nota text not null default '',
    criado_por uuid,
    criado_em timestamptz not null default now(),
    expira_em timestamptz not null,
    usado_em timestamptz,
    usado_por uuid,
    revogado_em timestamptz
  )`
];

let feito = null;
export function garanteMigracoes() {
  if (!feito) {
    feito = (async () => { for (const p of PASSOS) await q(p); })()
      .catch((e) => { feito = null; throw e; });
  }
  return feito;
}
