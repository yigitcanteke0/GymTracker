-- Dinlenme bildirimi: cihaz başına en son kurulan sayaç.
-- Sayaç atlanır ya da yenisi başlarsa token değişir, eski bildirim gönderilmez.
create table public.rest_alerts (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  device_id  uuid not null,
  token      uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);
alter table public.rest_alerts enable row level security;
create policy "own rest alerts" on public.rest_alerts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.rest_alerts to authenticated;
