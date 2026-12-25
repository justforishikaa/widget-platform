begin;
create table if not exists public.icon_favorites (
 user_id uuid not null references auth.users(id) on delete cascade,
 icon_id text not null check (icon_id ~ '^[a-z0-9-]+:[a-z0-9-]+$' and length(icon_id)<=200),
 created_at timestamptz not null default now(),
 primary key(user_id,icon_id)
);
alter table public.icon_favorites enable row level security;
revoke all on public.icon_favorites from anon;
grant select,insert,delete on public.icon_favorites to authenticated;
drop policy if exists "Own icon favorites" on public.icon_favorites;
create policy "Own icon favorites" on public.icon_favorites for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('private-icons','private-icons',false,2097152,array['image/png','image/jpeg','image/webp','image/gif'])
on conflict(id) do update set public=false,file_size_limit=2097152,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Read own private icons" on storage.objects;
create policy "Read own private icons" on storage.objects for select to authenticated using (bucket_id='private-icons' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Upload own private icons" on storage.objects;
create policy "Upload own private icons" on storage.objects for insert to authenticated with check (bucket_id='private-icons' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Delete own private icons" on storage.objects;
create policy "Delete own private icons" on storage.objects for delete to authenticated using (bucket_id='private-icons' and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
