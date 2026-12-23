-- ============================================================================
-- schema.sql  —  BASE DE DADOS DA ÁREA DO CLIENTE (Nkela Studios)
-- ----------------------------------------------------------------------------
-- Como usar: no Supabase, abra "SQL Editor" > "New query", cole TODO este
-- ficheiro e carregue em "Run". Pode correr mais do que uma vez sem problema.
--
-- O que cria:
--   • tabela "galerias": um cliente = uma galeria, com código, limite e estado;
--   • tabela "fotos": as fotos de cada galeria e se o cliente as escolheu;
--   • 3 funções que o CLIENTE usa com o código (abrir, escolher, finalizar);
--   • a pasta de fotos "fotos-clientes" (só com tamanho reduzido; os originais
--     ficam sempre com o estúdio);
--   • as regras de segurança: só o administrador (com login) mexe nas tabelas.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------- TABELAS ----------
create table if not exists galerias (
  id          uuid primary key default gen_random_uuid(),
  codigo      text unique not null,                       -- ex.: NK-7H3K9Q
  cliente     text not null,
  titulo      text,                                       -- ex.: "Casamento Ana e Pedro"
  limite      int  not null default 30 check (limite > 0),-- nº de fotos que o cliente pode escolher
  estado      text not null default 'aberta' check (estado in ('aberta', 'enviada')),
  observacoes text,                                       -- nota final do cliente
  criada_em   timestamptz not null default now(),
  enviada_em  timestamptz
);

create table if not exists fotos (
  id            uuid primary key default gen_random_uuid(),
  galeria_id    uuid not null references galerias(id) on delete cascade,
  caminho       text not null,        -- ficheiro no armazenamento (a miniatura acaba em _m.webp)
  nome_original text,                 -- nome da foto original, para o estúdio a encontrar
  ordem         int  not null default 0,
  selecionada   boolean not null default false
);
create index if not exists fotos_galeria_idx on fotos (galeria_id, ordem);

-- ---------- SEGURANÇA DAS TABELAS ----------
-- Ninguém sem login lê ou escreve directamente. O cliente só usa as funções abaixo.
alter table galerias enable row level security;
alter table fotos    enable row level security;

drop policy if exists admin_galerias on galerias;
drop policy if exists admin_fotos    on fotos;
create policy admin_galerias on galerias for all to authenticated using (true) with check (true);
create policy admin_fotos    on fotos    for all to authenticated using (true) with check (true);

-- ---------- FUNÇÕES DO CLIENTE (precisam do código) ----------
create or replace function abrir_galeria(p_codigo text) returns json
language plpgsql security definer set search_path = public as $$
declare g galerias;
begin
  select * into g from galerias where codigo = upper(trim(p_codigo));
  if not found then return null; end if;
  return json_build_object(
    'cliente', g.cliente, 'titulo', g.titulo, 'limite', g.limite,
    'estado', g.estado, 'observacoes', g.observacoes,
    'fotos', coalesce((
      select json_agg(json_build_object('id', f.id, 'caminho', f.caminho, 'selecionada', f.selecionada)
                      order by f.ordem, f.id)
      from fotos f where f.galeria_id = g.id), '[]'::json)
  );
end $$;

create or replace function guardar_selecao(p_codigo text, p_foto uuid, p_marcada boolean) returns int
language plpgsql security definer set search_path = public as $$
declare g galerias; n int;
begin
  select * into g from galerias where codigo = upper(trim(p_codigo));
  if not found then raise exception 'codigo'; end if;
  if g.estado <> 'aberta' then raise exception 'fechada'; end if;
  if p_marcada then
    select count(*) into n from fotos where galeria_id = g.id and selecionada;
    if n >= g.limite
       and not exists (select 1 from fotos where id = p_foto and galeria_id = g.id and selecionada) then
      raise exception 'limite';
    end if;
  end if;
  update fotos set selecionada = p_marcada where id = p_foto and galeria_id = g.id;
  select count(*) into n from fotos where galeria_id = g.id and selecionada;
  return n;
end $$;

create or replace function finalizar_selecao(p_codigo text, p_observacoes text) returns int
language plpgsql security definer set search_path = public as $$
declare g galerias; n int;
begin
  select * into g from galerias where codigo = upper(trim(p_codigo));
  if not found then raise exception 'codigo'; end if;
  if g.estado <> 'aberta' then raise exception 'fechada'; end if;
  update galerias set estado = 'enviada', enviada_em = now(),
         observacoes = left(coalesce(p_observacoes, ''), 1000)
   where id = g.id;
  select count(*) into n from fotos where galeria_id = g.id and selecionada;
  return n;
end $$;

revoke all on function abrir_galeria(text), guardar_selecao(text, uuid, boolean), finalizar_selecao(text, text) from public;
grant execute on function abrir_galeria(text), guardar_selecao(text, uuid, boolean), finalizar_selecao(text, text) to anon, authenticated;

-- ---------- PASTA DAS FOTOS ----------
-- Pública para leitura, mas os nomes dos ficheiros são aleatórios (impossíveis de adivinhar)
-- e só se conhecem depois de abrir a galeria com o código. Só o administrador envia/apaga.
insert into storage.buckets (id, name, public) values ('fotos-clientes', 'fotos-clientes', true)
on conflict (id) do nothing;

drop policy if exists "admin ve fotos"    on storage.objects;
drop policy if exists "admin envia fotos" on storage.objects;
drop policy if exists "admin muda fotos"  on storage.objects;
drop policy if exists "admin apaga fotos" on storage.objects;
create policy "admin ve fotos"    on storage.objects for select to authenticated using (bucket_id = 'fotos-clientes');
create policy "admin envia fotos" on storage.objects for insert to authenticated with check (bucket_id = 'fotos-clientes');
create policy "admin muda fotos"  on storage.objects for update to authenticated using (bucket_id = 'fotos-clientes');
create policy "admin apaga fotos" on storage.objects for delete to authenticated using (bucket_id = 'fotos-clientes');
