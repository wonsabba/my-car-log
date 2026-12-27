alter table public.fund_dtl enable row level security;

grant select, insert, update, delete on table public.fund_dtl to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'fund_dtl'
      and policyname = 'authenticated users can select fund detail'
  ) then
    create policy "authenticated users can select fund detail"
    on public.fund_dtl
    for select
    to authenticated
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'fund_dtl'
      and policyname = 'authenticated users can insert fund detail'
  ) then
    create policy "authenticated users can insert fund detail"
    on public.fund_dtl
    for insert
    to authenticated
    with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'fund_dtl'
      and policyname = 'authenticated users can update fund detail'
  ) then
    create policy "authenticated users can update fund detail"
    on public.fund_dtl
    for update
    to authenticated
    using (true)
    with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'fund_dtl'
      and policyname = 'authenticated users can delete fund detail'
  ) then
    create policy "authenticated users can delete fund detail"
    on public.fund_dtl
    for delete
    to authenticated
    using (true);
  end if;
end
$$;

notify pgrst, 'reload schema';
