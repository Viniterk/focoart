// Esquema do banco (Postgres/Neon). Todas as instruções são idempotentes (IF NOT EXISTS),
// então podem rodar de novo sem apagar nada. Executado por /api/setup ou colado no SQL Editor do Neon
// (o mesmo conteúdo está em db/schema.sql).
export const SCHEMA = [
`create table if not exists usuarios (
  id uuid primary key,
  email text not null unique,
  nome text not null,
  senha_hash text,
  papel text not null default 'segurado' check (papel in ('segurado','seguradora')),
  sessao_v integer not null default 0,
  email_verificado boolean not null default false,
  google_sub text,
  criado_em timestamptz not null default now()
)`,
`create table if not exists solicitacoes (
  id uuid primary key,
  protocolo text not null unique,
  user_id uuid not null references usuarios(id),
  status text not null default 'pendente' check (status in ('pendente','emitido','recusado')),
  segurado_nome text not null,
  segurado_doc text not null,
  segurado_endereco text not null,
  segurado_email text not null,
  segurado_tel text not null default '',
  apolice text not null default '',
  finalidade text not null,
  vigencia_inicio date not null,
  vigencia_fim date not null,
  local_risco text not null,
  beneficiario text not null default '',
  observacoes text not null default '',
  valor_total numeric(16,2) not null,
  criado_em timestamptz not null default now(),
  emitido_em timestamptz,
  emitido_por_nome text,
  emitido_por_user uuid references usuarios(id),
  recusado_em timestamptz,
  recusa_motivo text not null default '',
  config_emissao jsonb,
  extras jsonb not null default '[]'::jsonb,
  check (vigencia_fim > vigencia_inicio)
)`,
`alter table usuarios alter column senha_hash drop not null`,
`alter table usuarios add column if not exists sessao_v integer not null default 0`,
`alter table usuarios add column if not exists email_verificado boolean not null default false`,
`alter table usuarios add column if not exists google_sub text`,
`create unique index if not exists usuarios_google_sub_idx on usuarios (google_sub)`,
`alter table solicitacoes add column if not exists extras jsonb not null default '[]'::jsonb`,
`create index if not exists solicitacoes_user_idx on solicitacoes (user_id, criado_em desc)`,
`create index if not exists solicitacoes_status_idx on solicitacoes (status, criado_em desc)`,
`create table if not exists obras (
  id bigserial primary key,
  solicitacao_id uuid not null references solicitacoes(id) on delete cascade,
  ordem int not null,
  titulo text not null,
  artista text not null,
  ano text not null default '',
  tecnica text not null default '',
  dimensoes text not null default '',
  valor numeric(16,2) not null check (valor > 0)
)`,
`create index if not exists obras_solicitacao_idx on obras (solicitacao_id, ordem)`,
`create table if not exists eventos (
  id bigserial primary key,
  solicitacao_id uuid not null references solicitacoes(id) on delete cascade,
  tipo text not null,
  por_user uuid references usuarios(id),
  em timestamptz not null default now()
)`,
`create table if not exists config_seguradora (
  id int primary key check (id = 1),
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
)`,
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
)`,
`create table if not exists limites (
  chave text not null,
  em timestamptz not null default now()
)`,
`create index if not exists limites_idx on limites (chave, em)`
];
