import { AuthClient } from './vendor/supabase-auth.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const defaultMessages = {
  UNAVAILABLE: 'Hesap hizmetine şu anda ulaşılamıyor. Bağlantını kontrol edip yeniden dene.',
  AUTH_REQUIRED: 'Bu işlem için hesabına yeniden giriş yap.',
  FORBIDDEN: 'Bu ekranı görüntüleme yetkin yok.',
  CONFLICT: 'Bu kayıt başka bir oturumda değişti. Güncel kaydı yükleyip değişikliğini yeniden uygula.',
  VALIDATION: 'Girilen bilgiler geçersiz. Alanları kontrol et.',
  NOT_FOUND: 'Kayıt bulunamadı.'
};

export class AccountError extends Error {
  constructor(code, message = defaultMessages[code]) {
    super(message);
    this.name = 'AccountError';
    this.code = code;
  }
}

export function authError(error) {
  if (error instanceof AccountError) return error;
  const messages = {
    invalid_credentials: 'E-posta adresini ve parolanı kontrol et.',
    email_not_confirmed: 'E-posta adresine gönderilen doğrulama bağlantısını açtıktan sonra giriş yap.',
    email_address_invalid: 'Geçerli bir e-posta adresi gir.',
    email_address_not_authorized: 'Bu adrese doğrulama postası gönderilemedi. Platform yöneticisinin e-posta gönderim hizmetini yapılandırması gerekiyor.',
    over_email_send_rate_limit: 'Kısa sürede çok sayıda e-posta istendi. Bir süre sonra yeniden dene.',
    over_request_rate_limit: 'Çok sayıda deneme yapıldı. Bir süre sonra yeniden dene.',
    weak_password: 'Daha uzun ve tahmin edilmesi güç bir parola seç.',
    same_password: 'Önceki parolandan farklı bir parola seç.',
    otp_expired: 'E-posta bağlantısının süresi doldu. Yeni bir bağlantı iste.',
    flow_state_expired: 'Doğrulama bağlantısının süresi doldu. Yeni bir bağlantı iste.',
    bad_code_verifier: 'Bağlantıyı isteği başlattığın tarayıcıda aç veya yeni bir bağlantı iste.',
    flow_state_not_found: 'Bağlantı daha önce kullanılmış veya süresi dolmuş. Giriş yapmayı dene.',
    signup_disabled: 'Yeni hesap kaydı şu anda kapalı.',
    user_already_exists: 'Bu adres için giriş yapmayı veya parola yenilemeyi dene.'
  };
  if (messages[error?.code]) return new AccountError('VALIDATION', messages[error.code]);
  if (/error sending (confirmation|recovery|magic link) (email|mail)/i.test(error?.message || '')) {
    return new AccountError('UNAVAILABLE','Doğrulama veya kurtarma e-postası gönderilemedi. Yönetici, e-posta gönderim ayarlarını kontrol edebilir.');
  }
  if (error?.status === 429) return new AccountError('VALIDATION', messages.over_request_rate_limit);
  if ([401,403].includes(error?.status) || error?.code === 'session_not_found') return new AccountError('AUTH_REQUIRED');
  if (error?.status >= 400 && error?.status < 500) return new AccountError('VALIDATION');
  return new AccountError('UNAVAILABLE');
}

let client;
let initialized;
let boundId = null;
let localChange = false;
let recoveryId = null;
const recoveryKey = 'yds90-password-recovery';

function onAuthEvent(event, session) {
  if (event === 'PASSWORD_RECOVERY') {
    recoveryId = session?.user?.id ?? null;
    try { window.sessionStorage.setItem(recoveryKey, recoveryId || ''); } catch {}
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('yds-password-recovery'));
  }
  const changed = event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && session?.user?.id !== boundId);
  if (boundId && changed && !localChange) {
    boundId = null;
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('yds-account-changed'));
  }
}

function forgetRecovery() {
  recoveryId = null;
  try { window.sessionStorage.removeItem(recoveryKey); } catch {}
}

export function bindUser(id) { boundId = id; }
export function boundUser() { return boundId; }
export function isRecovery(id) {
  if (recoveryId === id) return true;
  try { return window.sessionStorage.getItem(recoveryKey) === id; } catch { return false; }
}

export async function authClient() {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE_URL) || !/^sb_publishable_[\w-]+$/.test(SUPABASE_PUBLISHABLE_KEY)) {
    throw new AccountError('UNAVAILABLE', 'Hesap bağlantısı henüz yapılandırılmadı.');
  }
  if (!client) {
    client = new AuthClient({
      url: SUPABASE_URL + '/auth/v1',
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      storageKey: 'yds90-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth',
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      skipAutoInitialize: true
    });
    client.onAuthStateChange(onAuthEvent);
    initialized = client.initialize();
  }
  const { error } = await initialized;
  if (error) {
    // Bağlantı hatasını ilk açılışta göster, ardından normal e-posta/parola girişine izin ver.
    initialized = Promise.resolve({ error: null });
    throw authError(error);
  }
  return client;
}

export async function authSession() {
  const { data, error } = await (await authClient()).getSession();
  if (error) throw authError(error);
  return data.session;
}

function credentials(email, password, create) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254) {
    throw new AccountError('VALIDATION', 'Geçerli bir e-posta adresi gir.');
  }
  if (typeof password !== 'string' || !password.length || (create && password.length < 8)) {
    throw new AccountError('VALIDATION', create ? 'En az sekiz karakterli bir parola gir.' : 'Parolanı gir.');
  }
  return { email: email.trim(), password };
}

const redirectTo = () => new URL('./index.html', import.meta.url).href;

export async function authenticate(email,password,create) {
  const values = credentials(email,password,create);
  const auth = await authClient();
  localChange = true;
  try {
    const result = create
      ? await auth.signUp({ ...values, options: { emailRedirectTo: redirectTo() } })
      : await auth.signInWithPassword(values);
    if (result.error) throw authError(result.error);
    forgetRecovery();
    return result.data.session;
  } finally {
    localChange = false;
  }
}

export async function signOut() {
  const expected = boundId;
  const auth = await authClient();
  const { data } = await auth.getSession();
  if (expected && data.session && data.session.user?.id !== expected) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('yds-account-changed'));
    throw new AccountError('AUTH_REQUIRED');
  }
  localChange = true;
  try {
    const { error } = await auth.signOut({ scope: 'local' });
    if (error) {
      // SDK çevrimdışıyken de cihazdaki oturumu kapatır. Açık özel ekranı da temizle.
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('yds-account-changed'));
      throw authError(error);
    }
  } finally {
    boundId = null;
    forgetRecovery();
    localChange = false;
  }
}

export async function resetPassword(email) {
  const address = credentials(email,'_',false).email;
  const { error } = await (await authClient()).resetPasswordForEmail(address,{ redirectTo: redirectTo() });
  if (error) throw authError(error);
}

export async function updatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) throw new AccountError('VALIDATION','En az sekiz karakterli bir parola gir.');
  const expected = boundId;
  const session = await authSession();
  if (!expected || session?.user?.id !== expected || expected !== boundId) throw new AccountError('AUTH_REQUIRED');
  // Aynı kökendeki başka sekme hesap değiştirirse parola yalnızca bu isteğin sahibine aittir.
  // GoTrue /user uç noktası için doğrulanan oturumun belirtecini istek başında sabitliyoruz.
  let response;
  try {
    response = await fetch(SUPABASE_URL + '/auth/v1/user', {
      method: 'PUT',
      headers: {apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer ' + session.access_token,'Content-Type':'application/json'},
      body: JSON.stringify({ password }), credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
      signal: AbortSignal.timeout(20000)
    });
  } catch { throw new AccountError('UNAVAILABLE'); }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw authError({status:response.status,code:body.error_code || body.code,message:body.msg || body.message});
  }
  if (boundId === expected) forgetRecovery();
}
