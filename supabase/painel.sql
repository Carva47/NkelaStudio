-- ============================================================================
-- painel.sql  —  NÍVEIS DE ACESSO, SERVIÇOS, PAGAMENTOS E DESPESAS
-- ----------------------------------------------------------------------------
-- Corre-se DEPOIS de schema.sql (SQL Editor > cole tudo > Run). Pode repetir.
--
-- Níveis de acesso (tabela "perfis"):
--   admin      → tudo: galerias, serviços, valores, pagamentos, despesas,
--                relatórios financeiros e equipa
--   gestor     → galerias e serviços (sem ver dinheiro) e relatórios de contagens
--   assistente → só vê galerias e carrega fotos
-- Quem não tem perfil activo não acede a nada.
-- ============================================================================

create table if not exists perfis (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  nome      text not null,
  nivel     text not null check (nivel in ('admin', 'gestor', 'assistente')),
  activo    boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table perfis enable row level security;   -- sem regras: só se mexe pelas funções abaixo

create or replace function nivel_actual() returns text
language sql stable security definer set search_path = public as $$
  select nivel from perfis where user_id = auth.uid() and activo
$$;
revoke all on function nivel_actual() from public;
grant execute on function nivel_actual() to authenticated;

-- ---------- SERVIÇOS, PAGAMENTOS, DESPESAS ----------
create table if not exists servicos (
  id         uuid primary key default gen_random_uuid(),
  cliente    text not null,
  tipo       text not null,                      -- ex.: Casamento, Sessão simples, Quadro...
  data       date not null default current_date,
  notas      text,
  criado_em  timestamptz not null default now()
);
create index if not exists servicos_data_idx on servicos (data);

-- O valor cobrado fica à parte para o gestor não o ver
create table if not exists servico_valores (
  servico_id uuid primary key references servicos(id) on delete cascade,
  valor      numeric(14,2) not null default 0 check (valor >= 0)
);

create table if not exists pagamentos (
  id         uuid primary key default gen_random_uuid(),
  servico_id uuid not null references servicos(id) on delete cascade,
  valor      numeric(14,2) not null check (valor > 0),
  data       date not null default current_date,
  metodo     text,                                -- ex.: Dinheiro, Transferência, Multicaixa
  nota       text
);
create index if not exists pagamentos_servico_idx on pagamentos (servico_id);

create table if not exists despesas (
  id         uuid primary key default gen_random_uuid(),
  descricao  text not null,
  categoria  text not null,
  valor      numeric(14,2) not null check (valor > 0),
  data       date not null default current_date,
  nota       text
);
create index if not exists despesas_data_idx on despesas (data);

alter table servicos        enable row level security;
alter table servico_valores enable row level security;
alter table pagamentos      enable row level security;
alter table despesas        enable row level security;

-- ---------- REGRAS (substituem as antigas "qualquer utilizador com login") ----------
drop policy if exists admin_galerias on galerias;
drop policy if exists admin_fotos    on fotos;
drop policy if exists g_ver on galerias;    drop policy if exists g_criar on galerias;
drop policy if exists g_mudar on galerias;  drop policy if exists g_apagar on galerias;
drop policy if exists f_ver on fotos;       drop policy if exists f_criar on fotos;
drop policy if exists f_mudar on fotos;     drop policy if exists f_apagar on fotos;

create policy g_ver    on galerias for select to authenticated using (nivel_actual() is not null);
create policy g_criar  on galerias for insert to authenticated with check (nivel_actual() in ('admin','gestor'));
create policy g_mudar  on galerias for update to authenticated using (nivel_actual() in ('admin','gestor')) with check (nivel_actual() in ('admin','gestor'));
create policy g_apagar on galerias for delete to authenticated using (nivel_actual() in ('admin','gestor'));

create policy f_ver    on fotos for select to authenticated using (nivel_actual() is not null);
create policy f_criar  on fotos for insert to authenticated with check (nivel_actual() is not null);
create policy f_mudar  on fotos for update to authenticated using (nivel_actual() in ('admin','gestor')) with check (nivel_actual() in ('admin','gestor'));
create policy f_apagar on fotos for delete to authenticated using (nivel_actual() in ('admin','gestor'));

drop policy if exists "admin ve fotos"    on storage.objects;
drop policy if exists "admin envia fotos" on storage.objects;
drop policy if exists "admin muda fotos"  on storage.objects;
drop policy if exists "admin apaga fotos" on storage.objects;
drop policy if exists "equipa ve fotos"    on storage.objects;
drop policy if exists "equipa envia fotos" on storage.objects;
drop policy if exists "equipa muda fotos"  on storage.objects;
drop policy if exists "equipa apaga fotos" on storage.objects;
create policy "equipa ve fotos"    on storage.objects for select to authenticated using (bucket_id = 'fotos-clientes' and nivel_actual() is not null);
create policy "equipa envia fotos" on storage.objects for insert to authenticated with check (bucket_id = 'fotos-clientes' and nivel_actual() is not null);
create policy "equipa muda fotos"  on storage.objects for update to authenticated using (bucket_id = 'fotos-clientes' and nivel_actual() in ('admin','gestor'));
create policy "equipa apaga fotos" on storage.objects for delete to authenticated using (bucket_id = 'fotos-clientes' and nivel_actual() in ('admin','gestor'));

drop policy if exists s_ver on servicos;  drop policy if exists s_criar on servicos;
drop policy if exists s_mudar on servicos; drop policy if exists s_apagar on servicos;
create policy s_ver    on servicos for select to authenticated using (nivel_actual() in ('admin','gestor'));
create policy s_criar  on servicos for insert to authenticated with check (nivel_actual() in ('admin','gestor'));
create policy s_mudar  on servicos for update to authenticated using (nivel_actual() in ('admin','gestor')) with check (nivel_actual() in ('admin','gestor'));
create policy s_apagar on servicos for delete to authenticated using (nivel_actual() = 'admin');

drop policy if exists sv_admin  on servico_valores;
drop policy if exists pag_admin on pagamentos;
drop policy if exists desp_admin on despesas;
create policy sv_admin   on servico_valores for all to authenticated using (nivel_actual() = 'admin') with check (nivel_actual() = 'admin');
create policy pag_admin  on pagamentos      for all to authenticated using (nivel_actual() = 'admin') with check (nivel_actual() = 'admin');
create policy desp_admin on despesas        for all to authenticated using (nivel_actual() = 'admin') with check (nivel_actual() = 'admin');

-- ---------- FUNÇÕES DA EQUIPA ----------
create or replace function meu_perfil() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('nome', p.nome, 'nivel', p.nivel,
                           'email', (select u.email::text from auth.users u where u.id = p.user_id))
  from perfis p where p.user_id = auth.uid() and p.activo
$$;

create or replace function listar_equipa() returns table (user_id uuid, email text, nome text, nivel text, activo boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if nivel_actual() is distinct from 'admin' then raise exception 'sem_acesso'; end if;
  return query
    select u.id, u.email::text, p.nome, p.nivel, p.activo
    from auth.users u left join perfis p on p.user_id = u.id
    order by u.created_at;
end $$;

create or replace function definir_perfil(p_user uuid, p_nome text, p_nivel text, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if nivel_actual() is distinct from 'admin' then raise exception 'sem_acesso'; end if;
  if p_nivel not in ('admin', 'gestor', 'assistente') then raise exception 'nivel'; end if;
  -- Nunca deixar a equipa sem nenhum administrador activo
  if exists (select 1 from perfis where user_id = p_user and nivel = 'admin' and activo)
     and (p_nivel <> 'admin' or not p_activo)
     and not exists (select 1 from perfis where nivel = 'admin' and activo and user_id <> p_user) then
    raise exception 'ultimo_admin';
  end if;
  insert into perfis (user_id, nome, nivel, activo) values (p_user, left(trim(p_nome), 80), p_nivel, p_activo)
  on conflict (user_id) do update set nome = excluded.nome, nivel = excluded.nivel, activo = excluded.activo;
end $$;

revoke all on function meu_perfil(), listar_equipa(), definir_perfil(uuid, text, text, boolean) from public;
grant execute on function meu_perfil(), listar_equipa(), definir_perfil(uuid, text, text, boolean) to authenticated;

-- ==========================================================================
-- PRIMEIRO ADMINISTRADOR (já executado no projecto nkela_studios)
-- Quem já tinha conta antes desta atualização fica como administrador.
-- Numa instalação nova, depois de criar a sua conta em Authentication → Users:
--   insert into perfis (user_id, nome, nivel)
--   select id, 'Administrador', 'admin' from auth.users on conflict do nothing;
-- ==========================================================================

-- ==========================================================================
-- ATUALIZAÇÃO 2: pacote, preço de tabela e desconto  (já executada no projecto)
-- ==========================================================================
alter table servicos add column if not exists pacote text;
alter table servico_valores add column if not exists preco numeric not null default 0;
alter table servico_valores add column if not exists desconto numeric not null default 0;
update servico_valores set preco = valor where preco = 0 and valor > 0;
alter table servico_valores drop constraint if exists servico_valores_desconto_ok;
alter table servico_valores add constraint servico_valores_desconto_ok check (desconto >= 0 and desconto <= preco);
-- "valor" continua a ser o TOTAL A PAGAR (preço − desconto)
alter table servico_valores drop constraint if exists servico_valores_total_ok;
alter table servico_valores add constraint servico_valores_total_ok check (valor = preco - desconto);
