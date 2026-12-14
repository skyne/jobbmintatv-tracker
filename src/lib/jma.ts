import type { Episode, Kind, Season, ShowDetail, ShowSummary } from '../types';

export const BASE = 'https://jobbmintatv.pro';

function absUrl(href: string): string {
  if (!href) return '';
  if (href.startsWith('http://') || href.startsWith('https://')) return href;
  if (href.startsWith('//')) return 'https:' + href;
  if (href.startsWith('/')) return BASE + href;
  return BASE + '/' + href;
}

function decodeBuffer(buf: ArrayBuffer): string {
  try {
    const d = new TextDecoder('windows-1250');
    const t = d.decode(buf);
    const bad = (t.match(/\uFFFD/g) || []).length;
    if (bad > 5) return new TextDecoder('utf-8').decode(buf);
    return t;
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

function maybeUnwrapJson(text: string): string {
  const t = text.trim();
  if (!t.startsWith('{')) return text;
  try {
    const obj = JSON.parse(t) as { contents?: unknown };
    if (typeof obj.contents === 'string' && obj.contents.length > 200) return obj.contents;
  } catch { /* not json */ }
  return text;
}

function looksLikeHtml(text: string): boolean {
  const t = text.toLowerCase();
  if (t.includes('cf-error-details') || t.includes('cloudflare')) return false;
  return t.includes('jobbmintatv') || t.includes('/online/');
}

async function fetchText(url: string, init?: RequestInit, timeoutMs = 8000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = maybeUnwrapJson(decodeBuffer(await res.arrayBuffer()));
    if (!text || text.length < 200) throw new Error('empty response');
    if (!looksLikeHtml(text)) throw new Error('invalid response');
    return text;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHtml(targetUrl: string): Promise<string> {
  const cacheKey = 'jma:html:' + targetUrl;
  try {
    const c = sessionStorage.getItem(cacheKey);
    if (c) { const o = JSON.parse(c) as { t: number; v: string }; if (Date.now() - o.t < 5 * 60_000 && o.v) return o.v; }
  } catch { /* ignore */ }

  const urls = [
    `https://allorigins.hexlet.app/raw?disableCache=true&url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
  ];
  const errors: string[] = [];
  let html = '';
  for (const url of urls) {
    try {
      html = await fetchText(url, undefined, 8000);
      break;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (!html) {
    // last resort: hexlet JSON wrapper
    try {
      html = await fetchText(`https://allorigins.hexlet.app/get?disableCache=true&url=${encodeURIComponent(targetUrl)}`, undefined, 10000);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (!html) {
    const msg = errors[0] || 'Nem sikerült betölteni';
    throw new Error(msg.includes('408') || msg === 'timeout' ? 'Időtúllépés (408) — a proxy lassú, próbáld újra' : `Betöltési hiba (${errors.slice(0, 2).join(', ')})`);
  }
  try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), v: html })); } catch { /* ignore */ }
  return html;
}

export function slugFromUrl(url: string): string {
  const m = url.match(/\/online\/([^/]+)\/?/);
  return m ? decodeURIComponent(m[1]) : url;
}

export function parseShowCards(html: string, forcedKind?: Kind): ShowSummary[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: ShowSummary[] = [];
  const seen = new Set<string>();
  const anchors = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/online/"]'));
  for (const a of anchors) {
    const href = absUrl(a.getAttribute('href') || '');
    const m = href.match(/\/online\/([^/]+)\/?$/);
    if (!m) continue;
    const slug = decodeURIComponent(m[1]);
    if (seen.has(slug)) continue;
    const img = a.querySelector('img');
    const cover = absUrl(img?.getAttribute('src') || img?.getAttribute('data-src') || '');
    const bold = a.querySelector('b,strong');
    let title = (bold?.textContent || img?.getAttribute('alt') || slug).trim().replace(/\s+/g, ' ');
    const text = (a.textContent || '').replace(/\s+/g, ' ');
    const imdbM = text.match(/imdb\s*:?\s*([0-9.]+)/i);
    const yearM = text.match(/\b(19|20)\d{2}\b/);
    let kind: Kind = forcedKind || 'sorozat';
    if (!forcedKind) {
      const section = a.closest('div,section');
      const secText = (section?.previousElementSibling?.textContent || '').toLowerCase();
      if (secText.includes('film')) kind = 'film';
      else if (secText.includes('sorozat')) kind = 'sorozat';
    }
    if (!title || title.length < 2) continue;
    seen.add(slug);
    out.push({ id: slug, title, kind, year: yearM ? yearM[0] : undefined, imdb: imdbM ? imdbM[1] : undefined, cover, url: `${BASE}/online/${encodeURIComponent(slug)}/` });
  }
  return out;
}

export function parseSearchResults(html: string): ShowSummary[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: ShowSummary[] = [];
  const seen = new Set<string>();
  const anchors = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/online/"]'));
  for (const a of anchors) {
    const href = absUrl(a.getAttribute('href') || '');
    const m = href.match(/\/online\/([^/]+)\//);
    if (!m) continue;
    const slug = decodeURIComponent(m[1]);
    if (seen.has(slug)) continue;
    const isRoot = /\/online\/[^/]+\/?$/.test(href);
    const img = a.querySelector('img');
    const bold = a.querySelector('b,strong');
    let title = (bold?.textContent || img?.getAttribute('alt') || '').trim().replace(/\s+/g, ' ');
    if (!title) {
      const t = (a.textContent || '').trim().replace(/\s+/g, ' ');
      if (t && !/^\d+\.?(évad|rész)?$/i.test(t) && t.length > 2) title = t.replace(/\s+\d+\.évad.*$/i, '').trim();
    }
    if (!title || title.length < 2) continue;
    if (!isRoot && !img && !bold) continue;
    seen.add(slug);
    const cover = absUrl(img?.getAttribute('src') || '');
    const text = (a.textContent || '').replace(/\s+/g, ' ');
    const yearM = text.match(/\b(19|20)\d{2}\b/);
    out.push({ id: slug, title, kind: 'sorozat', year: yearM?.[0], cover, url: `${BASE}/online/${encodeURIComponent(slug)}/` });
  }
  return out;
}

export function parseShowDetail(html: string, url: string): ShowDetail {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const slug = slugFromUrl(url);
  const titleEl = doc.querySelector('h1,h2,.cim,.title');
  let title = (titleEl?.textContent || slug).trim().replace(/\s+/g, ' ');
  title = title.replace(/\s*-\s*JobbMintATv.*$/i, '').replace(/\s*online.*$/i, '').trim() || slug;
  const ogImg = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
  const coverImg = doc.querySelector('.borito img, .adatlap img, img[src*="/borito/"]')?.getAttribute('src') || '';
  const cover = absUrl(ogImg || coverImg);
  const desc = (doc.querySelector('meta[name="description"]')?.getAttribute('content')
    || doc.querySelector('.leiras, .tartalom, #leiras, [itemprop="description"]')?.textContent
    || '').trim().replace(/\s+/g, ' ');

  const seasonMap = new Map<number, Episode[]>();
  const anchors = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/online/"]'));
  for (const a of anchors) {
    const href = absUrl(a.getAttribute('href') || '');
    const sm = href.match(/\/online\/([^/]+)\/(\d+)_evad\/?$/);
    if (sm && decodeURIComponent(sm[1]) === slug) {
      const n = parseInt(sm[2], 10);
      if (!seasonMap.has(n)) seasonMap.set(n, []);
    }
    const em = href.match(/\/online\/([^/]+)\/(\d+)_evad\/(\d+)_resz\/?/);
    if (em && decodeURIComponent(em[1]) === slug) {
      const s = parseInt(em[2], 10);
      const e = parseInt(em[3], 10);
      if (!seasonMap.has(s)) seasonMap.set(s, []);
      const arr = seasonMap.get(s)!;
      if (!arr.some((x) => x.episode === e)) arr.push({ season: s, episode: e, url: `${BASE}/online/${encodeURIComponent(slug)}/${s}_evad/${e}_resz/` });
    }
  }
  const seasons: Season[] = Array.from(seasonMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([number, episodes]) => ({ number, episodes: episodes.sort((a, b) => a.episode - b.episode) }));

  const kind: Kind = seasons.length > 0 ? 'sorozat' : 'film';
  const bodyText = (doc.body?.textContent || '').replace(/\s+/g, ' ');
  const yearM = bodyText.match(/\b(19|20)\d{2}\b/);
  const imdbM = bodyText.match(/imdb\s*:?\s*([0-9.]+)/i);
  return { id: slug, title, kind, year: yearM?.[0], imdb: imdbM?.[1], cover, url: `${BASE}/online/${encodeURIComponent(slug)}/`, description: desc || undefined, seasons };
}

export function parseSeasonEpisodes(html: string, showUrl: string, seasonNumber: number): Episode[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const slug = slugFromUrl(showUrl);
  const out: Episode[] = [];
  const seen = new Set<number>();
  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="_resz"]'))) {
    const href = absUrl(a.getAttribute('href') || '');
    const em = href.match(/\/online\/([^/]+)\/(\d+)_evad\/(\d+)_resz\/?/);
    if (!em) continue;
    if (decodeURIComponent(em[1]) !== slug) continue;
    const s = parseInt(em[2], 10);
    const e = parseInt(em[3], 10);
    if (s !== seasonNumber || seen.has(e)) continue;
    seen.add(e);
    out.push({ season: s, episode: e, url: `${BASE}/online/${encodeURIComponent(slug)}/${s}_evad/${e}_resz/` });
  }
  return out.sort((a, b) => a.episode - b.episode);
}

export async function fetchHome(): Promise<{ latest: ShowSummary[]; trendingSeries: ShowSummary[]; trendingFilms: ShowSummary[] }> {
  // Use catalog pages (smaller/more reliable than homepage) and merge.
  const [seriesRes, filmRes, homeRes] = await Promise.allSettled([
    fetchHtml(`${BASE}/sorozatok/1/1`),
    fetchHtml(`${BASE}/filmek/1/1`),
    fetchHtml(`${BASE}/`),
  ]);

  const uniq = (arr: ShowSummary[]) => { const s = new Set<string>(); return arr.filter(x => (s.has(x.id)?false:(s.add(x.id),true))); };
  const trendingSeries: ShowSummary[] = [];
  const trendingFilms: ShowSummary[] = [];
  let latest: ShowSummary[] = [];

  if (seriesRes.status === 'fulfilled') trendingSeries.push(...parseShowCards(seriesRes.value, 'sorozat'));
  if (filmRes.status === 'fulfilled') trendingFilms.push(...parseShowCards(filmRes.value, 'film'));
  if (homeRes.status === 'fulfilled') {
    latest = parseShowCards(homeRes.value);
    // also try to extract trending sections from homepage if catalog pages were thin
    const doc = new DOMParser().parseFromString(homeRes.value, 'text/html');
    const headings = Array.from(doc.querySelectorAll('h2,h3,a'));
    for (const h of headings) {
      const t = (h.textContent || '').toLowerCase();
      if ((t.includes('felkapott sorozatok') || t.includes('legnézettebb sorozatok')) && trendingSeries.length < 6) {
        const block = h.closest('section,div')?.parentElement || h.parentElement;
        if (block) trendingSeries.push(...parseShowCards(block.innerHTML, 'sorozat'));
      }
      if ((t.includes('felkapott film') || t.includes('legnézettebb film')) && trendingFilms.length < 6) {
        const block = h.closest('section,div')?.parentElement || h.parentElement;
        if (block) trendingFilms.push(...parseShowCards(block.innerHTML, 'film'));
      }
    }
  }

  // fallback: if homepage failed but catalogs worked, use catalogs as latest too
  if (latest.length === 0) latest = [...trendingSeries.slice(0, 12), ...trendingFilms.slice(0, 12)];

  const result = { latest: uniq(latest).slice(0, 30), trendingSeries: uniq(trendingSeries).slice(0, 24), trendingFilms: uniq(trendingFilms).slice(0, 24) };
  if (result.latest.length === 0 && result.trendingSeries.length === 0 && result.trendingFilms.length === 0) {
    const errs = [seriesRes, filmRes, homeRes].filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason instanceof Error ? r.reason.message : String(r.reason));
    throw new Error(errs[0] || 'Nem sikerült betölteni');
  }
  return result;
}

export async function searchShows(query: string): Promise<ShowSummary[]> {
  const q = query.trim();
  if (!q) return [];
  const results: ShowSummary[] = [];
  const seen = new Set<string>();
  const push = (items: ShowSummary[]) => { for (const it of items) { if (!seen.has(it.id) && it.id !== 'Aloldal_new') { seen.add(it.id); results.push(it); } } };

  // 1) Try GET-style search endpoints via proxies (the site accepts kereses param on keres endpoint patterns; fall back to catalog filter)
  const searchUrls = [
    `${BASE}/kereses.php?kereses=${encodeURIComponent(q)}`,
    `${BASE}/kereses.php`,
  ];
  for (const su of searchUrls) {
    try {
      const html = await fetchHtml(su);
      push(parseSearchResults(html));
      if (results.length) break;
    } catch { /* next */ }
  }

  // 2) POST fallback via proxies that may forward it
  if (results.length === 0) {
    try {
      const target = `${BASE}/kereses.php`;
      const body = `kereses=${encodeURIComponent(q)}`;
      for (const pu of [
        `https://corsproxy.io/?url=${encodeURIComponent(target)}`,
        `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
      ]) {
        try {
          const html = await fetchText(pu, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
          push(parseSearchResults(html));
          if (results.length) break;
        } catch { /* next */ }
      }
    } catch { /* ignore */ }
  }

  // 3) Catalog client-side filter (reliable when search endpoint is blocked)
  if (results.length < 5) {
    const pages = [`${BASE}/sorozatok/1/1`, `${BASE}/sorozatok/1/2`, `${BASE}/sorozatok/1/3`, `${BASE}/filmek/1/1`, `${BASE}/filmek/1/2`];
    const ql = q.toLowerCase();
    const settled = await Promise.allSettled(pages.map((p) => fetchHtml(p)));
    for (const s of settled) {
      if (s.status !== 'fulfilled') continue;
      const kind: Kind = s.value.includes('/filmek/') ? 'film' : 'sorozat';
      push(parseShowCards(s.value, kind).filter((c) => c.title.toLowerCase().includes(ql) || c.id.toLowerCase().includes(ql)));
    }
  }

  // 4) Direct slug guess
  if (results.length === 0) {
    const slugGuess = q.replace(/\s+/g, '_');
    try {
      const html = await fetchHtml(`${BASE}/online/${encodeURIComponent(slugGuess)}/`);
      const d = parseShowDetail(html, `${BASE}/online/${slugGuess}/`);
      if (d.title && d.title.toLowerCase() !== 'jobbmintatv') push([{ id: d.id, title: d.title, kind: d.kind, cover: d.cover, url: d.url, year: d.year, imdb: d.imdb }]);
    } catch { /* no */ }
  }
  return results.slice(0, 40);
}

export async function fetchShowDetail(url: string): Promise<ShowDetail> {
  const html = await fetchHtml(url);
  const detail = parseShowDetail(html, url);
  if (detail.seasons.length > 0 && detail.seasons.every((s) => s.episodes.length === 0)) {
    const filled = await Promise.all(detail.seasons.map(async (s) => {
      try {
        const sHtml = await fetchHtml(`${BASE}/online/${encodeURIComponent(detail.id)}/${s.number}_evad/`);
        return { ...s, episodes: parseSeasonEpisodes(sHtml, url, s.number) };
      } catch { return s; }
    }));
    detail.seasons = filled;
  }
  detail.seasons.sort((a, b) => a.number - b.number);
  for (const s of detail.seasons) s.episodes.sort((a, b) => a.episode - b.episode);
  return detail;
}

export function episodeId(season: number, episode: number): string { return `s${season}e${episode}`; }
export function isWatched(progress: { watched: Record<string, unknown> } | undefined, season: number, episode: number): boolean {
  if (!progress) return false;
  return Boolean(progress.watched[episodeId(season, episode)]);
}
