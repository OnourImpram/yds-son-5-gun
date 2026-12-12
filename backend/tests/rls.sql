-- Gerçek kullanıcıları değiştirmeden aynı işlem içinde izinleri ve kayıt akışını doğrular.
begin;
select set_config('yds.member_a',gen_random_uuid()::text,true),
       set_config('yds.member_b',gen_random_uuid()::text,true),
       set_config('yds.session_a',gen_random_uuid()::text,true),
       set_config('yds.session_b',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) values
  (current_setting('yds.member_a')::uuid,current_setting('yds.member_a')||'@example.invalid',now()),
  (current_setting('yds.member_b')::uuid,current_setting('yds.member_b')||'@example.invalid',null);
insert into auth.sessions(id,user_id) values
  (current_setting('yds.session_a')::uuid,current_setting('yds.member_a')::uuid),
  (current_setting('yds.session_b')::uuid,current_setting('yds.member_b')::uuid);
insert into yds_private.pending_owners(email,profile)
  values(current_setting('yds.member_b')||'@example.invalid','{"displayName":"Test hesabı","target":75}');

set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.yds_session_v1()','execute') or
     has_schema_privilege(current_user,'yds_private','usage') then
    raise exception 'Anonim kullanıcı erişim elde etti';
  end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_b'),
  'role','authenticated','session_id',current_setting('yds.session_b'))::text,true);
do $$
begin
  begin
    perform public.yds_session_v1();
    raise exception 'Doğrulanmamış hesap açıldı';
  exception when invalid_authorization_specification then null; end;
end $$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_a'),
  'role','authenticated','session_id',current_setting('yds.session_a'))::text,true);
do $$
declare answer jsonb;
begin
  answer := public.yds_session_v1();
  if (answer->>'isAdmin')::boolean is distinct from false then raise exception 'A kullanıcısı yönetici görüldü'; end if;
  if public.yds_load_v1('profile') is distinct from '{"data":{},"revision":0}'::jsonb then raise exception 'Başlangıç revizyonu hatalı'; end if;
  answer := public.yds_save_v1('profile','{"displayName":"Çalışan A"}',0);
  if (answer->>'revision')::integer is distinct from 1 then raise exception 'Profil revizyonu artmadı'; end if;
  answer := public.yds_save_v1('progress','{"attempts":[],"config":{"target":75}}',0);
  if public.yds_load_v1('progress') is distinct from answer then raise exception 'İlerleme geri okunamadı'; end if;
  begin
    perform public.yds_save_pair_v1('{"displayName":"Geri alınmalı"}','{"attempts":[]}',1,0);
    raise exception 'Eski ilerleme revizyonuyla çift kayıt kabul edildi';
  exception when serialization_failure then null; end;
  if public.yds_load_v1('profile') is distinct from '{"data":{"displayName":"Çalışan A"},"revision":1}'::jsonb
    then raise exception 'Yarım içe aktarım profilde kaldı'; end if;
  answer := public.yds_save_pair_v1('{"displayName":"Çalışan A"}','{"attempts":[],"config":{"target":80}}',1,1);
  if answer#>>'{profile,revision}' is distinct from '2' or answer#>>'{progress,revision}' is distinct from '2'
    then raise exception 'Çift kaydın revizyonları birlikte artmadı'; end if;
  begin
    perform public.yds_save_v1('progress','{"attempts":[]}',0);
    raise exception 'Eski revizyon kabul edildi';
  exception when serialization_failure then null; end;
  begin
    perform public.yds_save_v1('profile','{"isAdmin":true}',1);
    raise exception 'Rol alanı kabul edildi';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.yds_save_v1('progress','{"attempts":true}',1);
    raise exception 'Geçersiz içe aktarım kabul edildi';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.yds_admin_get_v1(current_setting('yds.member_b')::uuid);
    raise exception 'Öğrenci yönetici verisini okudu';
  exception when insufficient_privilege then null; end;
  begin
    perform public.yds_admin_list_v1();
    raise exception 'Öğrenci hesapları listeledi';
  exception when insufficient_privilege then null; end;
  begin
    perform email from yds_private.pending_owners;
    raise exception 'Öğrenci sahip adreslerini okudu';
  exception when insufficient_privilege then null; end;
  begin
    insert into yds_private.admins values(current_setting('yds.member_a')::uuid);
    raise exception 'Öğrenci yönetici rolü yazdı';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update auth.users set email_confirmed_at = now() where id = current_setting('yds.member_b')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_b'),
  'role','authenticated','session_id',current_setting('yds.session_b'))::text,true);
do $$
declare member uuid := current_setting('yds.member_a')::uuid;
begin
  if (public.yds_session_v1()->>'isAdmin')::boolean is distinct from true then raise exception 'Doğrulanmış sahip rolü yok'; end if;
  if public.yds_load_v1('profile')#>>'{data,target}' is distinct from '75' then raise exception 'Sahip profili yüklenmedi'; end if;
  perform public.yds_session_v1();
  if public.yds_load_v1('profile')->>'revision' is distinct from '1' then raise exception 'Sahip profili iki kez yüklendi'; end if;
  if public.yds_admin_get_v1(member)#>>'{profile,data,displayName}' is distinct from 'Çalışan A' then raise exception 'Yönetici öğrenci profilini okuyamadı'; end if;
  if public.yds_load_v1('progress') is distinct from '{"data":{},"revision":0}'::jsonb then raise exception 'İlerleme hesaplar arasında karıştı'; end if;
end $$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_a'),
  'role','authenticated','session_id',current_setting('yds.session_b'))::text,true);
do $$
begin
  begin
    perform public.yds_session_v1();
    raise exception 'Bir üyeye başka bir üyenin oturumu bağlandı';
  exception when invalid_authorization_specification then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_a'),
  'role','authenticated','session_id',current_setting('yds.session_a'))::text,true);
do $$
begin
  if exists(select 1 from yds_private.accounts where id=current_setting('yds.member_b')::uuid)
    then raise exception 'A kullanıcısı B kaydına erişti'; end if;
  begin
    update yds_private.accounts set profile='{}' where id=current_setting('yds.member_b')::uuid;
    raise exception 'A kullanıcısı B kaydına yazdı';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
begin
  if not exists(select 1 from yds_private.pending_owners
    where email=current_setting('yds.member_b')||'@example.invalid'
      and claimed_by=current_setting('yds.member_b')::uuid and claimed_at is not null
      and profile->>'displayName'='Test hesabı')
  then raise exception 'Özel başlangıç kaydının sahiplik geçmişi korunmadı'; end if;
end $$;
update auth.sessions set not_after=now()-interval '1 minute' where id=current_setting('yds.session_a')::uuid;
set local role authenticated;
do $$
begin
  begin
    perform public.yds_load_v1('progress');
    raise exception 'Süresi dolmuş oturum kabul edildi';
  exception when invalid_authorization_specification then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('yds.member_a'),
  'role','authenticated','session_id',gen_random_uuid()::text)::text,true);
do $$
begin
  begin
    perform public.yds_load_v1('progress');
    raise exception 'Sunucuda bulunmayan oturum kabul edildi';
  exception when invalid_authorization_specification then null; end;
end $$;
reset role;
select 'YDS izolasyon, rol, doğrulama, içe aktarım ve revizyon kontrolleri geçti' as result;
rollback;
