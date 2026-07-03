// Supabase client + auth/data helpers for the Streamora mobile app.
import { createClient, type User } from '@supabase/supabase-js';
import type { ContentItem } from './components/streamora-data';

const SUPABASE_URL = 'https://ejhyplcyastkdbclbldc.supabase.co';
const SUPABASE_KEY = 'sb_publishable_weAfd6TMWzuCxja6hq6XnQ_p9Hs34Mw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const TYPE_TV = 2;

// ---- auth ----
export async function signUp(email: string, password: string, displayName?: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName || email.split('@')[0] } },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export function onAuth(cb: (user: User | null) => void) {
  supabase.auth.getUser().then(({ data }) => cb(data.user ?? null));
  const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => cb(session?.user ?? null));
  return () => sub.subscription.unsubscribe();
}

export function displayName(user: User | null): string {
  return (user?.user_metadata?.display_name as string) || user?.email?.split('@')[0] || 'Guest';
}

// ---- watchlist ----
export async function getWatchlist(): Promise<ContentItem[]> {
  const { data, error } = await supabase.from('watchlist').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(rowToItem);
}

export async function isInWatchlist(subjectId: string): Promise<boolean> {
  const { data } = await supabase.from('watchlist').select('id').eq('subject_id', String(subjectId)).maybeSingle();
  return !!data;
}

export async function addToWatchlist(item: ContentItem) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('Not signed in');
  const row = {
    user_id: u.user.id,
    subject_id: String(item.subjectId ?? item.id),
    detail_path: item.detailPath ?? null,
    title: item.title ?? null,
    cover: item.poster ?? null,
    subject_type: item.subjectType ?? (item.type === 'series' ? 2 : 1),
    year: item.year ?? null,
    rating: item.rating ? Number(item.rating) : null,
  };
  const { error } = await supabase.from('watchlist').upsert(row, { onConflict: 'user_id,subject_id' });
  if (error) throw error;
}

export async function removeFromWatchlist(subjectId: string) {
  const { error } = await supabase.from('watchlist').delete().eq('subject_id', String(subjectId));
  if (error) throw error;
}

// ---- watch history (continue watching) ----
export async function getHistory(limit = 20): Promise<ContentItem[]> {
  const { data, error } = await supabase
    .from('watch_history')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map(r => ({
    ...rowToItem(r),
    progress: r.duration_seconds > 0 ? Math.round((r.position_seconds / r.duration_seconds) * 100) : 0,
  }));
}

export async function recordHistory(
  item: ContentItem,
  opts: { position?: number; duration?: number; season?: number; episode?: number } = {}
) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return;
  const row = {
    user_id: u.user.id,
    subject_id: String(item.subjectId ?? item.id),
    detail_path: item.detailPath ?? null,
    title: item.title ?? null,
    cover: item.poster ?? null,
    subject_type: item.subjectType ?? (item.type === 'series' ? 2 : 1),
    season: opts.season ?? 0,
    episode: opts.episode ?? 0,
    position_seconds: opts.position ?? 0,
    duration_seconds: opts.duration ?? 0,
    updated_at: new Date().toISOString(),
  };
  await supabase.from('watch_history').upsert(row, { onConflict: 'user_id,subject_id,season,episode' });
}

function rowToItem(r: any): ContentItem {
  const isTv = Number(r.subject_type) === TYPE_TV;
  return {
    id: String(r.subject_id),
    title: r.title || 'Untitled',
    genres: [],
    rating: r.rating ? String(r.rating) : '',
    year: r.year || 0,
    duration: '',
    language: '',
    backdrop: r.cover || '',
    poster: r.cover || '',
    description: '',
    cast: [],
    type: isTv ? 'series' : 'movie',
    detailPath: r.detail_path || undefined,
    subjectId: String(r.subject_id),
    subjectType: Number(r.subject_type) || 1,
  };
}
