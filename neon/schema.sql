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

-- ---------------------------------------------------------------------------
-- Everything else worth keeping: every date you watched something, the
-- settings that follow you, and dated copies of the lot to go back to.
-- ---------------------------------------------------------------------------

-- The watch history: one row per episode or movie, `key` as the app has it
-- ("t:<title id>:<season>:<episode>" or "m:<title id>"). `dates` maps each
-- time watched (minutes since 1970) to a clock: 0 for a date simply logged,
-- else the second it was last put back (positive) or taken off (negative).
-- So a date only goes when somebody took it off, never by being missing.
create table public.tvt_watches (
  user_id text not null default (auth.user_id()),
  key text not null,
  dates jsonb not null,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key),
  constraint tvt_watches_key check (length(key) <= 130 and key ~ '^(t:[^:]+:[0-9]+:[0-9]+|m:[^:]+)$'),
  constraint tvt_watches_dates check (jsonb_typeof(dates) = 'object' and pg_column_size(dates) < 32000)
);
create index tvt_watches_changed on public.tvt_watches (user_id, synced_at);

-- Two histories of one episode as one: every date in either, and for a date
-- in both, the later word on it. A tie keeps the date.
create function public.tvt_merge_dates(a jsonb, b jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(m.k, m.v), '{}'::jsonb) from (
    select distinct on (u.k) u.k, u.v from (
      select key as k, value::bigint as v from jsonb_each_text(a)
      union all
      select key, value::bigint from jsonb_each_text(b)
    ) u
    order by u.k, abs(u.v) desc, u.v desc
  ) m;
$$;

-- A save is always merged into what's there, here in the database, so no
-- device (or bug) can shrink the history by saving a shorter one.
create function public.tvt_watches_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.dates := public.tvt_merge_dates(old.dates, new.dates);
  if new.dates = old.dates then return null; end if;
  new.user_id := old.user_id;
  new.key := old.key;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;
create trigger tvt_watches_guard before update on public.tvt_watches
  for each row execute function public.tvt_watches_guard();

-- Settings that follow you (where you watch, spoilers): one object each.
create table public.tvt_settings (
  user_id text primary key default (auth.user_id()),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  constraint tvt_settings_data check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 16000)
);

-- Dated copies of a whole account: `data` is { items, watchLog, settings },
-- as in a backup file. `sum` tells a copy with nothing new in it.
create table public.tvt_copies (
  id bigint generated always as identity primary key,
  user_id text not null default (auth.user_id()),
  made_at timestamptz not null default clock_timestamp(),
  kind text not null,
  titles int not null,
  dates int not null,
  sum text not null,
  data jsonb not null,
  constraint tvt_copies_kind check (kind in ('auto', 'hand', 'before'))
);
create index tvt_copies_newest on public.tvt_copies (user_id, made_at desc);

alter table public.tvt_watches enable row level security;
alter table public.tvt_watches force row level security;
alter table public.tvt_settings enable row level security;
alter table public.tvt_settings force row level security;
alter table public.tvt_copies enable row level security;
alter table public.tvt_copies force row level security;

create policy tvt_watches_own on public.tvt_watches for all to authenticated
  using ((select auth.user_id()) = user_id)
  with check ((select auth.user_id()) = user_id);
create policy tvt_settings_own on public.tvt_settings for all to authenticated
  using ((select auth.user_id()) = user_id)
  with check ((select auth.user_id()) = user_id);
-- A copy can't be changed, nor removed in its first week.
create policy tvt_copies_read on public.tvt_copies for select to authenticated
  using ((select auth.user_id()) = user_id);
create policy tvt_copies_make on public.tvt_copies for insert to authenticated
  with check ((select auth.user_id()) = user_id);
create policy tvt_copies_prune on public.tvt_copies for delete to authenticated
  using ((select auth.user_id()) = user_id and made_at < now() - interval '7 days');

grant select on public.tvt_watches, public.tvt_settings, public.tvt_copies to authenticated;
grant insert (key, dates), update (dates) on public.tvt_watches to authenticated;
grant insert (data, updated_at), update (data, updated_at) on public.tvt_settings to authenticated;
grant insert (kind, titles, dates, sum, data), delete on public.tvt_copies to authenticated;

-- As tvt_pull and tvt_push, for the watch history. Rows are [key, dates].
create function public.tvt_pull_watches(p_since timestamptz default null, p_after text default '', p_limit int default 2000)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'at', statement_timestamp(),
    'live', (select count(*) from public.tvt_watches w),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_array(r.key, r.dates) order by r.key)
      from (
        select w.key, w.dates from public.tvt_watches w
        where (p_since is null or w.synced_at > p_since - interval '5 minutes')
          and w.key > p_after
        order by w.key
        limit least(greatest(p_limit, 1), 2000)
      ) r), '[]'::jsonb));
$$;
create function public.tvt_push_watches(p_rows jsonb)
returns int language plpgsql security invoker set search_path = '' as $$
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Expected up to 2000 rows';
  end if;
  insert into public.tvt_watches (key, dates)
  select distinct on (r ->> 0) r ->> 0, r -> 1 from jsonb_array_elements(p_rows) r
  where jsonb_typeof(r -> 1) = 'object' order by r ->> 0
  on conflict (user_id, key) do update set dates = excluded.dates;
  return jsonb_array_length(p_rows);
end;
$$;

create function public.tvt_save_settings(p jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.tvt_settings (data, updated_at) values (p, now())
  on conflict (user_id) do update set data = excluded.data, updated_at = excluded.updated_at;
$$;

-- What the account holds, counted here rather than taken from the app.
create function public.tvt_saved()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'titles', (select count(*) from public.tvt_items i where not i.deleted),
    'dates', (select count(*) from public.tvt_watches w, jsonb_each_text(w.dates) e where e.value !~ '^-'),
    'copies', (select count(*) from public.tvt_copies c),
    'copy_at', (select max(c.made_at) from public.tvt_copies c));
$$;

-- Copy the account as it is now, made from its rows here, so nothing is sent
-- again. 'auto': at most one in 20 hours. Any kind: none when there's nothing
-- to copy or nothing changed since the last. Then thin the old ones: every
-- copy for a week, one a week for five weeks, one a month for a year.
create function public.tvt_make_copy(p_kind text default 'auto')
returns bigint language plpgsql security invoker set search_path = '' as $$
declare d jsonb; n int; w int; s text; made bigint;
begin
  if p_kind = 'auto' and exists (select 1 from public.tvt_copies c where c.kind = 'auto' and c.made_at > now() - interval '20 hours') then
    return null;
  end if;
  select count(*), jsonb_build_object('items', coalesce(jsonb_agg(i.data order by i.id), '[]'::jsonb))
    into n, d from public.tvt_items i where not i.deleted;
  select coalesce(sum(jsonb_array_length(x.mins)), 0), d || jsonb_build_object('watchLog', coalesce(jsonb_object_agg(x.key, x.mins), '{}'::jsonb))
    into w, d from (
      select t.key, jsonb_agg(e.key::bigint order by e.key::bigint) as mins
      from public.tvt_watches t, jsonb_each_text(t.dates) e where e.value !~ '^-' group by t.key
    ) x;
  if n = 0 and w = 0 then return null; end if;
  d := d || jsonb_build_object('settings', coalesce((select t.data from public.tvt_settings t), '{}'::jsonb));
  s := md5(d::text);
  if s = (select c.sum from public.tvt_copies c order by c.made_at desc, c.id desc limit 1) then return null; end if;
  insert into public.tvt_copies (kind, titles, dates, sum, data) values (p_kind, n, w, s, d) returning id into made;
  delete from public.tvt_copies c where c.made_at < now() - interval '7 days' and c.id not in (
    select k.id from (
      select o.id, o.made_at,
        row_number() over (partition by date_trunc('week', o.made_at) order by o.made_at desc) as in_week,
        row_number() over (partition by date_trunc('month', o.made_at) order by o.made_at desc) as in_month
      from public.tvt_copies o
    ) k
    where (k.in_week = 1 and k.made_at > now() - interval '35 days')
       or (k.in_month = 1 and k.made_at > now() - interval '1 year'));
  return made;
end;
$$;

-- The copies, newest first, without what's in them; and one with it.
create function public.tvt_list_copies()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'at', c.made_at, 'kind', c.kind, 'titles', c.titles, 'dates', c.dates)
    order by c.made_at desc, c.id desc), '[]'::jsonb) from public.tvt_copies c;
$$;
create function public.tvt_get_copy(p_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select c.data from public.tvt_copies c where c.id = p_id;
$$;

revoke all on function public.tvt_merge_dates(jsonb, jsonb), public.tvt_watches_guard(),
  public.tvt_pull_watches(timestamptz, text, int), public.tvt_push_watches(jsonb), public.tvt_save_settings(jsonb),
  public.tvt_saved(), public.tvt_make_copy(text), public.tvt_list_copies(), public.tvt_get_copy(bigint) from public;
grant execute on function public.tvt_merge_dates(jsonb, jsonb),
  public.tvt_pull_watches(timestamptz, text, int), public.tvt_push_watches(jsonb), public.tvt_save_settings(jsonb),
  public.tvt_saved(), public.tvt_make_copy(text), public.tvt_list_copies(), public.tvt_get_copy(bigint) to authenticated;
