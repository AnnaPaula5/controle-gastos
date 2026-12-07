-- =====================================================================
-- Controle de Gastos de Casa — estrutura do banco (Supabase / Postgres)
-- Cole tudo no SQL Editor da Supabase e clique em "Run". Pode rodar de novo
-- sem perder dados (só cria o que ainda não existe).
-- =====================================================================

create extension if not exists pgcrypto;

-- Categorias de entradas e saídas
create table if not exists categorias (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  tipo        text not null check (tipo in ('entrada','saida')),
  cor         text not null default '#64748b',
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- Cartões de crédito
create table if not exists cartoes (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  dia_fechamento  int  not null check (dia_fechamento between 1 and 31),
  dia_vencimento  int  not null check (dia_vencimento between 1 and 31),
  cor             text not null default '#7c3aed',
  ativo           boolean not null default true,
  criado_em       timestamptz not null default now()
);

-- Lançamentos fixos (salário, aluguel, internet...)
create table if not exists recorrentes (
  id            uuid primary key default gen_random_uuid(),
  tipo          text not null check (tipo in ('entrada','saida')),
  descricao     text not null,
  categoria_id  uuid references categorias(id) on delete set null,
  valor         numeric(12,2) not null check (valor > 0),
  dia           int not null check (dia between 1 and 31),
  forma         text not null default 'pix' check (forma in ('dinheiro','pix','debito','cartao')),
  cartao_id     uuid references cartoes(id) on delete set null,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);

-- Entradas e saídas. Compras parceladas no cartão geram uma linha por parcela,
-- todas com o mesmo compra_id; fatura_mes = 1º dia do mês de vencimento da fatura.
create table if not exists lancamentos (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null check (tipo in ('entrada','saida')),
  data            date not null,
  descricao       text not null,
  categoria_id    uuid references categorias(id) on delete set null,
  valor           numeric(12,2) not null check (valor > 0),
  forma           text not null check (forma in ('dinheiro','pix','debito','cartao')),
  cartao_id       uuid references cartoes(id) on delete restrict,
  fatura_mes      date,
  compra_id       uuid,
  parcela         int not null default 1,
  total_parcelas  int not null default 1,
  recorrente_id   uuid references recorrentes(id) on delete set null,
  estorno         boolean not null default false,
  antecipado      boolean not null default false,
  criado_por      uuid default auth.uid(),
  criado_em       timestamptz not null default now(),
  check (forma <> 'cartao' or (cartao_id is not null and fatura_mes is not null))
);
create index if not exists lanc_data_idx   on lancamentos (data);
create index if not exists lanc_fatura_idx on lancamentos (cartao_id, fatura_mes);
create index if not exists lanc_compra_idx on lancamentos (compra_id);

-- Faturas: valor cobrado pelo banco (para conferência) e se já foi paga
create table if not exists faturas (
  id              uuid primary key default gen_random_uuid(),
  cartao_id       uuid not null references cartoes(id) on delete cascade,
  mes             date not null,
  valor_banco     numeric(12,2),
  paga            boolean not null default false,
  data_pagamento  date,
  valor_pago      numeric(12,2),
  parcelado_vezes int,
  parcelado_inicio date,
  parcelado_resto numeric(12,2),
  parcelado_valores jsonb,
  criado_em       timestamptz not null default now(),
  unique (cartao_id, mes)
);

-- Segurança: só usuários logados acessam (novos cadastros ficam desligados
-- no painel, então só as contas criadas por você entram).
do $$
declare t text;
begin
  foreach t in array array['categorias','cartoes','recorrentes','lancamentos','faturas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "logados" on %I', t);
    execute format('create policy "logados" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Categorias iniciais (só se a tabela estiver vazia)
insert into categorias (nome, tipo, cor)
select * from (values
  ('Salário','entrada','#16a34a'),
  ('Extra','entrada','#22c55e'),
  ('Outras entradas','entrada','#4ade80'),
  ('Mercado','saida','#f97316'),
  ('Casa','saida','#0ea5e9'),
  ('Contas fixas','saida','#6366f1'),
  ('Transporte','saida','#eab308'),
  ('Saúde','saida','#ef4444'),
  ('Lazer','saida','#ec4899'),
  ('Compras','saida','#8b5cf6'),
  ('Outros','saida','#64748b')
) v(nome,tipo,cor)
where not exists (select 1 from categorias);
