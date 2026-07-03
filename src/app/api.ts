// Streamora API client — talks to the FastAPI backend and maps its normalized
// items into the app's ContentItem shape. UI stays identical; data is live.
import { API_BASE } from "./config";
import type { ContentItem } from "./components/streamora-data";

const TYPE_TV = 2;

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

function minsToDuration(mins?: number): string {
  if (!mins || mins <= 0 || mins > 100000) return "";
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// Map one backend normalized item -> ContentItem
export function mapItem(b: any): ContentItem {
  const isTv = Number(b.subjectType) === TYPE_TV;
  return {
    id: String(b.subjectId ?? b.detailPath ?? Math.random()),
    title: b.title ?? "Untitled",
    genres: Array.isArray(b.genre) ? b.genre.slice(0, 3) : [],
    rating: b.rating && b.rating > 0 ? Number(b.rating).toFixed(1) : "",
    year: Number(b.year) || 0,
    duration: minsToDuration(b.duration),
    language: b.origin || b.language || "",
    backdrop: b.backdrop || b.cover || "",
    poster: b.cover || b.backdrop || "",
    description: b.description || "",
    cast: [],
    isNew: !!b.isNew,
    isTrending: false,
    type: isTv ? "series" : "movie",
    detailPath: b.detailPath,
    subjectId: b.subjectId != null ? String(b.subjectId) : undefined,
    subjectType: Number(b.subjectType) || 1,
  };
}

function mapItems(arr: any[]): ContentItem[] {
  return (arr || [])
    .map(mapItem)
    .filter((it) => it.poster && it.title);
}

export type HomeData = {
  hero: ContentItem[];
  trending: ContentItem[];
  newReleases: ContentItem[];
  topRated: ContentItem[];
  continueWatching: ContentItem[];
};

const filter = (qs: string) =>
  getJSON<{ items: any[] }>(`/api/filter?${qs}`).then((d) => mapItems(d.items)).catch(() => []);

// Load everything the Home screen needs in parallel.
export async function getHomeData(): Promise<HomeData> {
  const [featured, trending, latest, topRated, popularTv] = await Promise.all([
    getJSON<{ items: any[] }>("/api/featured").then((d) => mapItems(d.items)).catch(() => []),
    filter("type=movie&sort=Hottest"),
    filter("type=movie&sort=Latest"),
    filter("type=movie&sort=Rating"),
    filter("type=tv&sort=Hottest"),
  ]);
  const hero = (featured.length ? featured : trending).slice(0, 6);
  const newReleases = latest.map((x) => ({ ...x, isNew: true }));
  return {
    hero,
    trending: trending.map((x) => ({ ...x, isTrending: true })),
    newReleases,
    topRated: topRated.length ? topRated : popularTv,
    continueWatching: popularTv.slice(0, 8),
  };
}

// Category-specific home data (Movies / Series / Anime tabs).
export async function getCategoryData(cat: string): Promise<HomeData> {
  const c = cat.toLowerCase();
  if (c === 'for you') return getHomeData();

  if (c === 'anime') {
    const [hottest, latest, rated] = await Promise.all([
      filter('type=anime&sort=Hottest'),
      filter('type=anime&sort=Latest'),
      filter('type=anime&sort=Rating'),
    ]);
    return {
      hero: (hottest.length ? hottest : rated).slice(0, 6),
      trending: hottest.map(x => ({ ...x, isTrending: true })),
      newReleases: latest.map(x => ({ ...x, isNew: true })),
      topRated: rated,
      continueWatching: rated.slice(0, 8),
    };
  }

  const type = c === 'series' ? 'tv' : 'movie';
  const [hottest, latest, rated] = await Promise.all([
    filter(`type=${type}&sort=Hottest`),
    filter(`type=${type}&sort=Latest`),
    filter(`type=${type}&sort=Rating`),
  ]);
  return {
    hero: (hottest.length ? hottest : rated).slice(0, 6),
    trending: hottest.map(x => ({ ...x, isTrending: true })),
    newReleases: latest.map(x => ({ ...x, isNew: true })),
    topRated: rated,
    continueWatching: rated.slice(0, 8),
  };
}

export async function searchContent(query: string, type = "all", page = 1): Promise<ContentItem[]> {
  const d = await getJSON<{ items: any[] }>(
    `/api/search?q=${encodeURIComponent(query)}&type=${type}&page=${page}`
  ).catch(() => ({ items: [] }));
  return mapItems(d.items);
}

export async function getSuggestions(query: string): Promise<string[]> {
  const d = await getJSON<{ suggestions: { word: string }[] }>(
    `/api/suggest?q=${encodeURIComponent(query)}`
  ).catch(() => ({ suggestions: [] }));
  return (d.suggestions || []).map((s) => s.word).filter(Boolean).slice(0, 8);
}

export type DetailData = {
  cast: Array<{ name: string; role: string; photo: string }>;
  seasons: Array<{ se: number; maxEp: number }>;
  description?: string;
};

export async function getDetails(detailPath: string): Promise<DetailData> {
  const d = await getJSON<any>(`/api/details?detailPath=${encodeURIComponent(detailPath)}`);
  const cast = (d.stars || [])
    .filter((s: any) => s.name)
    .map((s: any) => ({ name: s.name, role: s.character || "", photo: s.avatar || "" }));
  const seasons = (d.seasons || []).map((s: any) => ({ se: s.se, maxEp: s.maxEp }));
  return { cast, seasons, description: d.subject?.description };
}

export type DownloadOption = { resolution: number; url: string; size?: string };
export type DownloadsData = {
  downloads: DownloadOption[];
  captions: any[];
  streamHeaders: Record<string, string>;
  limited?: boolean;
};

export async function getDownloads(
  subjectId: string,
  detailPath: string,
  se = 0,
  ep = 0
): Promise<DownloadsData> {
  const d = await getJSON<any>(
    `/api/downloads?subjectId=${encodeURIComponent(subjectId)}&detailPath=${encodeURIComponent(
      detailPath
    )}&se=${se}&ep=${ep}`
  );
  return {
    downloads: d.downloads || [],
    captions: d.captions || [],
    streamHeaders: d.streamHeaders || {},
    limited: d.limited,
  };
}

// Build a proxied stream URL through the backend (adds required Referer/Origin).
// Works when the backend runs on an allowed (residential) IP.
export function proxyStreamUrl(url: string): string {
  return `${API_BASE}/api/stream?url=${encodeURIComponent(url)}`;
}
