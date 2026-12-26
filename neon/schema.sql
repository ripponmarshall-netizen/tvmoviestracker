-- Nostalgiaa: the tables behind sign-in and sync. Neon project "Nostalgiaa
-- (TV Tracker)", branch production, database neondb. Already applied there;
-- kept here to rebuild it (a new branch or project) from the Neon SQL Editor.
--
-- Also needed on the branch (Neon Console, or the Neon API):
--   * Neon Auth (Managed Better Auth), email and password on.
--   * Auth -> trusted domains: https://ripponmarshall-netizen.github.io
--   * Data API on neondb, auth provider Neon Auth, no default grants, CORS
--     allowed origin https://ripponmarshall-netizen.github.io
--   * Then refresh the Data API's schema cache.
-- The auth and Data API URLs go at the top of cloud.jsx.

-- One row per title per person. The title itself is the app's item object in
-- `data`, so a new field in the app needs no change here. A deleted title
-- stays as a tombstone (deleted = true), so other devices learn of it.
-- `synced_at` is the server's clock at the last change, so a device can ask
-- for only what changed since it last looked.
create table public.tvt_items (
  user_id text not null default (auth.user_id()),
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  constraint tvt_items_id_length check (length(id) between 1 and 100),
  constraint tvt_items_data_object check (jsonb_typeof(data) = 'object'),
  constraint tvt_items_data_size check (pg_column_size(data) < 32000)
);
create index tvt_items_changed on public.tvt_items (user_id, synced_at);

-- One row per person: the settings that follow you between devices.
create table public.tvt_profiles (
  user_id text primary key default (auth.user_id()),
  tmdb_key text,
  avatar text,
  username text,
  updated_at timestamptz not null default now(),
  constraint tvt_profiles_sizes check (
    length(coalesce(tmdb_key, '')) <= 1000
    and length(coalesce(avatar, '')) <= 400000
    and length(coalesce(username, '')) <= 100
  )
);

-- The newer edit wins here as well as in the app: `data.updated` is the
-- edit's time (ISO, UTC, so text order is time order), and a save holding an
-- older one than the row has is dropped. Two devices saving at once can't
-- undo each other. An identical save changes nothing.
create function public.tvt_items_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(new.data ->> 'updated', '') < coalesce(old.data ->> 'updated', '')
     or (new.data = old.data and new.deleted = old.deleted) then
    return null;
  end if;
  new.user_id := old.user_id;
  new.id := old.id;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;
create trigger tvt_items_guard before update on public.tvt_items
  for each row execute function public.tvt_items_guard();

-- Each signed-in person reaches only their own rows; nobody else's, and no
-- one at all without signing in (anonymous has no grants).
alter table public.tvt_items enable row level security;
alter table public.tvt_items force row level security;
alter table public.tvt_profiles enable row level security;
alter table public.tvt_profiles force row level security;

create policy tvt_items_own on public.tvt_items for all to authenticated
  using ((select auth.user_id()) = user_id)
  with check ((select auth.user_id()) = user_id);
create policy tvt_profiles_own on public.tvt_profiles for all to authenticated
  using ((select auth.user_id()) = user_id)
  with check ((select auth.user_id()) = user_id);

-- user_id and the clocks can't be written: they come from the sign-in and
-- the database.
grant usage on schema public to authenticated;
grant select on public.tvt_items, public.tvt_profiles to authenticated;
grant insert (id, data, deleted), update (data, deleted) on public.tvt_items to authenticated;
grant insert (tmdb_key, avatar, username, updated_at), update (tmdb_key, avatar, username, updated_at) on public.tvt_profiles to authenticated;

-- The functions below run as the person calling them, so the policies above
-- pick the rows. They don't name auth.user_id() themselves: the
-- `authenticated` role may not look inside the auth schema, though the
-- policies and column defaults may use it.
--
-- What changed since the server time in p_since (null: everything), a page
-- at a time by id. `at` is the server's clock now: pass it as p_since next
-- time. `live` is how many titles the account holds, so a device can tell
-- when its own idea of that is wrong. Looks back five minutes further, so a save that was still landing
-- during the last look isn't missed; seeing a row twice is harmless.
create function public.tvt_pull(p_since timestamptz default null, p_after text default '', p_limit int default 1000)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'at', statement_timestamp(),
    'live', (select count(*) from public.tvt_items i where not i.deleted),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'data', r.data, 'deleted', r.deleted) order by r.id)
      from (
        select i.id, i.data, i.deleted from public.tvt_items i
        where (p_since is null or i.synced_at > p_since - interval '5 minutes')
          and i.id > p_after
        order by i.id
        limit least(greatest(p_limit, 1), 1000)
      ) r), '[]'::jsonb));
$$;

-- Save titles: [{ id, data, deleted }]. Returns how many were sent.
create function public.tvt_push(p_rows jsonb)
returns int language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Expected up to 1000 rows';
  end if;
  insert into public.tvt_items (id, data, deleted)
  select distinct on (r ->> 'id') r ->> 'id', r -> 'data', coalesce((r ->> 'deleted')::boolean, false)
  from jsonb_array_elements(p_rows) r
  order by r ->> 'id', r -> 'data' ->> 'updated' desc
  on conflict (user_id, id) do update set data = excluded.data, deleted = excluded.deleted;
  select jsonb_array_length(p_rows) into n;
  return n;
end;
$$;

-- Save settings: only the keys given change ({ "username": "Rip" }); null
-- clears one.
create function public.tvt_save_profile(p jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.tvt_profiles as t (tmdb_key, avatar, username, updated_at)
  values (p ->> 'tmdb_key', p ->> 'avatar', p ->> 'username', now())
  on conflict (user_id) do update set
    tmdb_key = case when p ? 'tmdb_key' then excluded.tmdb_key else t.tmdb_key end,
    avatar = case when p ? 'avatar' then excluded.avatar else t.avatar end,
    username = case when p ? 'username' then excluded.username else t.username end,
    updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.tvt_items_guard(), public.tvt_pull(timestamptz, text, int),
  public.tvt_push(jsonb), public.tvt_save_profile(jsonb) from public;
grant execute on function public.tvt_pull(timestamptz, text, int),
  public.tvt_push(jsonb), public.tvt_save_profile(jsonb) to authenticated;
