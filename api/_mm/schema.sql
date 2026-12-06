-- Meter Maids database. Run once in the SQL editor of Meter Maids' own Supabase project.
-- Only the server (with the secret key) can read or change these tables: row level security
-- is on with no policies, and the functions are closed to the browser roles.

create table if not exists mm_docs (
  path text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists mm_meta (
  key text primary key,
  value jsonb not null
);
insert into mm_meta (key, value) values ('v', '0'::jsonb) on conflict (key) do nothing;
create table if not exists mm_push (
  endpoint text primary key,
  who text not null,
  sub jsonb not null,
  prefs jsonb not null default '{}'::jsonb,
  tz text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table mm_docs enable row level security;
alter table mm_meta enable row level security;
alter table mm_push enable row level security;

-- Deep merge used by "update": objects merge key by key, anything else is replaced.
create or replace function mm_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare k text; r jsonb;
begin
  if jsonb_typeof(a) <> 'object' or jsonb_typeof(b) <> 'object' then return b; end if;
  r := a;
  for k in select jsonb_object_keys(b) loop
    if r ? k and jsonb_typeof(r->k) = 'object' and jsonb_typeof(b->k) = 'object' then
      r := jsonb_set(r, array[k], mm_merge(r->k, b->k));
    else
      r := r || jsonb_build_object(k, b->k);
    end if;
  end loop;
  return r;
end $$;

-- Everything the app shows, or just the version when nothing changed since the caller's copy.
create or replace function mm_all(since bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cur bigint;
begin
  select (value #>> '{}')::bigint into cur from mm_meta where key = 'v';
  if since = cur then return jsonb_build_object('v', cur, 'same', true); end if;
  return jsonb_build_object('v', cur, 'docs', coalesce((select jsonb_object_agg(path, data) from mm_docs), '{}'::jsonb));
end $$;

-- Applies a batch of set/update/delete operations together. Returns the new version and each
-- document as it was before, so the server can tell what changed (for notifications).
create or replace function mm_write(ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb; p text; prev jsonb; before jsonb := '{}'::jsonb; nv bigint;
begin
  perform pg_advisory_xact_lock(61740);
  for o in select * from jsonb_array_elements(ops) loop
    p := o->>'path';
    select data into prev from mm_docs where path = p;
    if not before ? p then before := before || jsonb_build_object(p, coalesce(prev, 'null'::jsonb)); end if;
    if o->>'op' = 'set' then
      insert into mm_docs (path, data) values (p, o->'data')
        on conflict (path) do update set data = excluded.data, updated_at = now();
    elsif o->>'op' = 'update' then
      if prev is null then raise exception 'missing document' using errcode = 'MM404'; end if;
      update mm_docs set data = mm_merge(prev, o->'data'), updated_at = now() where path = p;
    elsif o->>'op' = 'delete' then
      delete from mm_docs where path = p;
    else
      raise exception 'bad op' using errcode = 'MM400';
    end if;
  end loop;
  if (select count(*) from mm_docs) > 25000 then raise exception 'quota' using errcode = 'MM413'; end if;
  update mm_meta set value = to_jsonb((value #>> '{}')::bigint + 1) where key = 'v'
    returning (value #>> '{}')::bigint into nv;
  return jsonb_build_object('v', nv, 'before', before);
end $$;

-- Wrong-password limit for the sign-in page: 10 misses in 15 minutes locks sign-in for the rest of that window.
create or replace function mm_login(failed boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare cur jsonb; n int; since double precision; now_s double precision := extract(epoch from now());
begin
  perform pg_advisory_xact_lock(61741);
  select value into cur from mm_meta where key = 'login';
  n := coalesce((cur->>'n')::int, 0);
  since := coalesce((cur->>'since')::double precision, 0);
  if now_s - since > 900 then n := 0; since := now_s; end if;
  if failed then n := n + 1; end if;
  insert into mm_meta (key, value) values ('login', jsonb_build_object('n', n, 'since', since))
    on conflict (key) do update set value = excluded.value;
  return n < 10;
end $$;

revoke all on function mm_all(bigint) from public, anon, authenticated;
revoke all on function mm_write(jsonb) from public, anon, authenticated;
revoke all on function mm_login(boolean) from public, anon, authenticated;
grant execute on function mm_all(bigint) to service_role;
grant execute on function mm_write(jsonb) to service_role;
grant execute on function mm_login(boolean) to service_role;
