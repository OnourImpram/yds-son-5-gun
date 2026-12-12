-- Tek kullanıcı hareketinde hem ayarlar hem çalışma kaydı değişiyorsa iki
-- revizyon da doğrulanmalıdır. İkinci yazı reddedilirse tüm işlem geri alınır.
create function public.yds_save_pair_v1(
  p_profile jsonb, p_progress jsonb, p_profile_revision integer, p_progress_revision integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved_profile jsonb;
  saved_progress jsonb;
begin
  saved_profile := yds_private.save_document('profile',p_profile,p_profile_revision);
  saved_progress := yds_private.save_document('progress',p_progress,p_progress_revision);
  return jsonb_build_object('profile',saved_profile,'progress',saved_progress);
end
$$;
revoke all on function public.yds_save_pair_v1(jsonb,jsonb,integer,integer) from public, anon, authenticated;
grant execute on function public.yds_save_pair_v1(jsonb,jsonb,integer,integer) to authenticated;
