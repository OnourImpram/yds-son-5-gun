// Public client configuration. This key cannot bypass database row-level security.
// Never place a service-role key, password or personal profile in this file.
export const SUPABASE_URL = 'https://jmxsbwtwyrzimeynsxzr.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_BJJH8xPUmRSuhyf0oCqoeg_RIpqksDk';

export const EXAM_CALENDAR = Object.freeze({
  name: '2027-YDS/1',
  date: '2027-03-28',
  registrationStart: '2027-02-03',
  registrationEnd: '2027-02-11',
  lateRegistration: '2027-02-18',
  source: 'https://osym.gov.tr/Sayfa/SinavTakvimi',
  checkedAt: '2026-12-12',
  timezone: 'Europe/Istanbul'
});
