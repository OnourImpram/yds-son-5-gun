import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { AccountError, authenticate, authSession, bindUser, boundUser, isRecovery, signOut } from './auth.js';
export { resetPassword, updatePassword } from './auth.js';

async function request(name, args, token) {
  let response;
  try {
    response = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify(args),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000)
    });
  } catch { throw new AccountError('UNAVAILABLE'); }
  let result;
  try { result = await response.json(); } catch { throw new AccountError('UNAVAILABLE'); }
  if (response.ok) return result;
  const codes = {'28000':'AUTH_REQUIRED','42501':'FORBIDDEN','40001':'CONFLICT','22023':'VALIDATION','22P02':'VALIDATION','P0002':'NOT_FOUND'};
  throw new AccountError(codes[result?.code] || (response.status === 401 ? 'AUTH_REQUIRED' : 'UNAVAILABLE'));
}

async function open(session) {
  if (!session) { bindUser(null); return null; }
  const member = await request('yds_session_v1',{},session.access_token);
  const current = await authSession();
  if (!member?.id || member.id !== session.user?.id || current?.user?.id !== member.id || typeof member.isAdmin !== 'boolean') {
    if (boundUser() === session.user?.id) bindUser(null);
    throw new AccountError('AUTH_REQUIRED');
  }
  bindUser(member.id);
  return { id: member.id, email: member.email, isAdmin: member.isAdmin, recovery: isRecovery(member.id) };
}

export async function getSession() {
  let session;
  try {
    session = await authSession();
    return await open(session);
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') throw error;
    // Eski isteğin reddi, bu sırada başka sekmede açılmış bir oturumu kapatmamalı.
    if (boundUser() === session?.user?.id) bindUser(null);
    return null;
  }
}
export async function login(email,password) { return open(await authenticate(email,password,false)); }
export async function register(email,password) { return open(await authenticate(email,password,true)); }
export const logout = signOut;

async function rpc(name,args,expectedId = boundUser()) {
  if (!expectedId) throw new AccountError('AUTH_REQUIRED');
  const session = await authSession();
  if (session?.user?.id !== expectedId || boundUser() !== expectedId) throw new AccountError('AUTH_REQUIRED');
  const result = await request(name,args,session.access_token);
  if (boundUser() !== expectedId) throw new AccountError('AUTH_REQUIRED');
  return result;
}

export const loadProfile = () => rpc('yds_load_v1',{p_kind:'profile'});
export const loadProgress = () => rpc('yds_load_v1',{p_kind:'progress'});

function validDocument(data,revision) {
  return Number.isSafeInteger(revision) && revision >= 0 && data !== null && typeof data === 'object' && !Array.isArray(data);
}

function save(kind,data,revision) {
  if (!validDocument(data,revision)) return Promise.reject(new AccountError('VALIDATION'));
  return rpc('yds_save_v1',{p_kind:kind,p_data:data,p_revision:revision});
}
export const saveProfile = (data,expectedRevision) => save('profile',data,expectedRevision);
export const saveProgress = (data,expectedRevision) => save('progress',data,expectedRevision);

export async function saveAccount(profile,progress,profileRevision,progressRevision) {
  if (!validDocument(profile,profileRevision) || !validDocument(progress,progressRevision)) {
    throw new AccountError('VALIDATION');
  }
  return rpc('yds_save_pair_v1',{
    p_profile:profile, p_progress:progress,
    p_profile_revision:profileRevision, p_progress_revision:progressRevision
  });
}

export async function adminList() {
  const result = [];
  const user = boundUser();
  const batch = 100;
  for (let offset = 0; ; offset += batch) {
    const page = await rpc('yds_admin_list_v1',{p_offset:offset,p_limit:batch},user);
    if (!Array.isArray(page)) throw new AccountError('UNAVAILABLE');
    result.push(...page);
    if (page.length < batch) return result;
  }
}
export const adminGet = id => rpc('yds_admin_get_v1',{p_user_id:id});
