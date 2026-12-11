-- Luan Finance: registo de baixas por mês, sem alterar lançamentos existentes.
begin;

create table if not exists public.despesas_baixas_mensais (
  despesa_id uuid not null references public.despesas(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  primary key (despesa_id, mes)
);
create index if not exists despesas_baixas_mensais_user_idx
  on public.despesas_baixas_mensais (user_id);
alter table public.despesas_baixas_mensais enable row level security;
revoke all on public.despesas_baixas_mensais from public, anon, authenticated;
grant select, insert, delete on public.despesas_baixas_mensais to authenticated;

drop policy if exists baixas_mensais_leitura on public.despesas_baixas_mensais;
create policy baixas_mensais_leitura on public.despesas_baixas_mensais
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists baixas_mensais_insercao on public.despesas_baixas_mensais;
create policy baixas_mensais_insercao on public.despesas_baixas_mensais
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.despesas d
      where d.id = despesas_baixas_mensais.despesa_id
        and d.user_id = (select auth.uid())
        and d.recorrente is true
        and despesas_baixas_mensais.mes > date_trunc('month', d.vencimento::timestamp)::date
    )
  );

drop policy if exists baixas_mensais_reversao on public.despesas_baixas_mensais;
create policy baixas_mensais_reversao on public.despesas_baixas_mensais
  for delete to authenticated using ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
commit;
