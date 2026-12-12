-- Uygulamaya ait tablolar PostgREST'in yayımladığı public şemasının dışındadır.
create schema yds_private;
revoke all on schema yds_private from public, anon, authenticated;
grant usage on schema yds_private to authenticated;

create table yds_private.accounts (
  id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile) = 'object'),
  profile_revision integer not null default 0 check (profile_revision >= 0),
  progress jsonb not null default '{}'::jsonb check (jsonb_typeof(progress) = 'object'),
  progress_revision integer not null default 0 check (progress_revision >= 0),
  updated_at timestamptz not null default now()
);
create table yds_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
-- Operatör doğrulanmış sahibin adresini ve özel başlangıç verisini buraya yükler.
-- İlk doğrulanmış giriş, sahipliği ve bağlanma zamanını aynı işlemde kaydeder.
-- Adres, özel başlangıç profili ve bu kayıt yalnızca veritabanı operatörüne açıktır.
-- claimed_by geçmişte bağlanan kimliği korur; o hesap kapanırsa adres yeniden kullanılamaz.
create table yds_private.pending_owners (
  email text primary key check (email <> '' and email = lower(btrim(email))),
  profile jsonb not null check (jsonb_typeof(profile) = 'object'),
  claimed_by uuid,
  claimed_at timestamptz,
  constraint yds_owner_claim_complete check ((claimed_by is null) = (claimed_at is null))
);
alter table yds_private.accounts enable row level security;
alter table yds_private.admins enable row level security;
alter table yds_private.pending_owners enable row level security;
revoke all on all tables in schema yds_private from public, anon, authenticated;
grant select on yds_private.accounts to authenticated;

-- Supabase tarafından imzalanmış JWT'nin konusu ve hâlen açık oturum kaydı birlikte aranır.
create function yds_private.member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id
  from auth.users u
  join auth.sessions s on s.user_id = u.id and s.id::text = (auth.jwt() ->> 'session_id')
  where u.id = auth.uid() and u.email_confirmed_at is not null and u.email is not null
    and u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= now())
    and (s.not_after is null or s.not_after > now())
$$;
create function yds_private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from yds_private.admins where user_id = yds_private.member_id())
$$;
create policy yds_read_account on yds_private.accounts for select to authenticated
  using (id = (select yds_private.member_id()) or (select yds_private.is_admin()));

create function yds_private.open_session() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := yds_private.member_id();
  address text;
  seed jsonb;
begin
  if member is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select email into strict address from auth.users where id = member;
  insert into yds_private.accounts(id) values(member) on conflict do nothing;
  select profile into seed
    from yds_private.pending_owners
    where email = lower(btrim(address)) and claimed_by is null
    for update;
  if found then
    insert into yds_private.admins(user_id) values(member) on conflict do nothing;
    update yds_private.accounts set profile = profile || seed,
      profile_revision = profile_revision + 1, updated_at = now() where id = member;
    update yds_private.pending_owners set claimed_by = member, claimed_at = now()
      where email = lower(btrim(address)) and claimed_by is null;
  end if;
  return jsonb_build_object('id',member,'email',address,'isAdmin',yds_private.is_admin());
end
$$;

create function yds_private.save_document(p_kind text, p_data jsonb, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member uuid := yds_private.member_id();
  next_revision integer;
begin
  if member is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('profile','progress') or p_revision is null or p_revision < 0
    or p_data is null or jsonb_typeof(p_data) <> 'object'
    or p_data ?| array['role','roles','isAdmin','is_admin','user_id','owner_id','__proto__','constructor','prototype']
  then raise exception 'VALIDATION' using errcode = '22023'; end if;

  if p_kind = 'profile' then
    if octet_length(p_data::text) > 32768
      or (p_data ? 'displayName' and (jsonb_typeof(p_data->'displayName') <> 'string'
            or char_length(p_data->>'displayName') > 120))
    then raise exception 'VALIDATION' using errcode = '22023'; end if;
  else
    if octet_length(p_data::text) > 4194304
      or (p_data ? 'config' and jsonb_typeof(p_data->'config') <> 'object')
      or (p_data ? 'attempts' and jsonb_typeof(p_data->'attempts') <> 'array')
      or (p_data ? 'reviews' and jsonb_typeof(p_data->'reviews') <> 'object')
      or (p_data ? 'completed' and jsonb_typeof(p_data->'completed') <> 'object')
    then raise exception 'VALIDATION' using errcode = '22023'; end if;
  end if;
  insert into yds_private.accounts(id) values(member) on conflict do nothing;
  if p_kind = 'profile' then
    update yds_private.accounts set profile = p_data, profile_revision = profile_revision + 1,
      updated_at = now() where id = member and profile_revision = p_revision returning profile_revision into next_revision;
  else
    update yds_private.accounts set progress = p_data, progress_revision = progress_revision + 1,
      updated_at = now() where id = member and progress_revision = p_revision returning progress_revision into next_revision;
  end if;
  if next_revision is null then raise exception 'CONFLICT' using errcode = '40001'; end if;
  return jsonb_build_object('data',p_data,'revision',next_revision);
end
$$;

-- Dış API'ler çağıranın rolüyle çalışır. Kişisel uçlarda hedef kimliği parametresi yoktur.
create function public.yds_session_v1() returns jsonb
language sql security invoker set search_path = '' as $$ select yds_private.open_session() $$;

create function public.yds_save_v1(p_kind text, p_data jsonb, p_revision integer) returns jsonb
language sql security invoker set search_path = '' as $$
  select yds_private.save_document(p_kind,p_data,p_revision)
$$;

create function public.yds_load_v1(p_kind text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  member uuid := yds_private.member_id();
  result jsonb;
begin
  if member is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('profile','progress') then raise exception 'VALIDATION' using errcode = '22023'; end if;
  select case when p_kind = 'profile' then jsonb_build_object('data',profile,'revision',profile_revision)
              else jsonb_build_object('data',progress,'revision',progress_revision) end
    into result from yds_private.accounts where id = member;
  return coalesce(result, jsonb_build_object('data','{}'::jsonb,'revision',0));
end
$$;

create function public.yds_admin_list_v1(p_offset integer default 0, p_limit integer default 100)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
  if not yds_private.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 200
    then raise exception 'VALIDATION' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(row) order by row.id),'[]'::jsonb) into result from (
    select id, left(coalesce(profile->>'displayName',''),120) as "displayName", updated_at as "updatedAt"
    from yds_private.accounts order by id limit p_limit offset p_offset
  ) as row;
  return result;
end
$$;

create function public.yds_admin_get_v1(p_user_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
  if not yds_private.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select jsonb_build_object('id',id,'profile',jsonb_build_object('data',profile,'revision',profile_revision),
    'progress',jsonb_build_object('data',progress,'revision',progress_revision)) into result
    from yds_private.accounts where id = p_user_id;
  if result is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  return result;
end
$$;

revoke all on all functions in schema yds_private from public, anon, authenticated;
grant execute on function yds_private.member_id(), yds_private.is_admin(), yds_private.open_session(),
  yds_private.save_document(text,jsonb,integer) to authenticated;
revoke all on function public.yds_session_v1(), public.yds_load_v1(text), public.yds_save_v1(text,jsonb,integer),
  public.yds_admin_list_v1(integer,integer), public.yds_admin_get_v1(uuid) from public, anon, authenticated;
grant execute on function public.yds_session_v1(), public.yds_load_v1(text), public.yds_save_v1(text,jsonb,integer),
  public.yds_admin_list_v1(integer,integer), public.yds_admin_get_v1(uuid) to authenticated;
