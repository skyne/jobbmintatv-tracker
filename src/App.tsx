import { useEffect, useMemo, useState } from 'react';
import './App.css';
import type { ShowDetail, ShowSummary } from './types';
import { BASE, episodeId, fetchHome, fetchShowDetail, searchShows } from './lib/jma';
import { markSeason, toggleEpisode, toggleFavorite, upsertShow, useAllProgress, useProgress } from './lib/store';

type Route =
  | { name: 'home' }
  | { name: 'search'; q: string }
  | { name: 'show'; slug: string }
  | { name: 'my' };

function parseRoute(): Route {
  const h = location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = h.split('?');
  const path = pathPart.startsWith('/') ? pathPart : '/' + pathPart;
  const params = new URLSearchParams(queryPart || '');
  if (path.startsWith('/search')) return { name: 'search', q: params.get('q') || '' };
  if (path.startsWith('/show/')) return { name: 'show', slug: decodeURIComponent(path.slice('/show/'.length).replace(/\/$/, '')) };
  if (path.startsWith('/my')) return { name: 'my' };
  return { name: 'home' };
}

function nav(to: string) { location.hash = to; }
function showUrl(slug: string) { return `${BASE}/online/${encodeURIComponent(slug)}/`; }

function useRoute() {
  const [r, setR] = useState<Route>(parseRoute());
  useEffect(() => {
    const on = () => setR(parseRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

function IconPlay() { return <span aria-hidden>▶</span>; }
function IconCheck() { return <span aria-hidden>✓</span>; }

function ShowCard({ show, onOpen }: { show: ShowSummary; onOpen: (s: ShowSummary) => void }) {
  const p = useProgress(show.id);
  const watched = p ? Object.keys(p.watched).length : 0;
  return (
    <button className="card" onClick={() => onOpen(show)} title={show.title}>
      <div className="poster">
        {show.cover ? <img src={show.cover} alt="" loading="lazy" /> : <div className="ph">🎬</div>}
        {show.imdb ? <span className="badge">IMDb {show.imdb}</span> : null}
        <span className="badge kind">{show.kind === 'film' ? 'Film' : 'Sorozat'}</span>
        {watched > 0 && <div className="progress-bar"><span style={{ width: '100%', opacity: 0.9 }} /></div>}
      </div>
      <div className="card-body">
        <div className="card-title">{show.title}</div>
        <div className="card-meta">
          {show.year ? <span>{show.year}</span> : null}
          {watched > 0 ? <span>{watched} nézve</span> : null}
        </div>
      </div>
    </button>
  );
}

function HomeView({ onOpen, onSearch }: { onOpen: (s: ShowSummary) => void; onSearch: (q: string) => void }) {
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [data, setData] = useState<{ latest: ShowSummary[]; trendingSeries: ShowSummary[]; trendingFilms: ShowSummary[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let dead = false;
    setLoading(true); setErr(null);
    fetchHome().then((d) => { if (!dead) { setData(d); setLoading(false); } }).catch((e) => { if (!dead) { setErr(String(e.message || e)); setLoading(false); } });
    return () => { dead = true; };
  }, [retry]);

  const openByLink = () => {
    const v = link.trim(); if (!v) return;
    const m = v.match(/jobbmintatv\.pro\/online\/([^/?#]+)/);
    const slug = m ? decodeURIComponent(m[1]) : v.replace(/\s+/g, '_');
    nav(`/show/${encodeURIComponent(slug)}`);
  };

  return (
    <>
      <form className="searchbar" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onSearch(q.trim()); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Keresés sorozat / film..." aria-label="Keresés" />
        <button type="submit">Keresés</button>
      </form>
      <div className="searchbar" style={{marginTop:-6}}>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="vagy jobbmintatv.pro link / név..." aria-label="Közvetlen link" />
        <button type="button" className="btn secondary" onClick={openByLink} style={{minWidth:90}}>Megnyit</button>
      </div>

      {loading && <div className="loading">Betöltés...</div>}
      {err && <div className="error">Nem sikerült betölteni a főoldalt. ({err})<div className="notice">A jobbmintatv.pro adatot publikus CORS proxyn keresztül töltjük be — ez néha időtúllépést dob.</div>
        <div style={{marginTop:10, display:'flex', gap:8, flexWrap:'wrap'}}>
          <button className="btn" onClick={() => setRetry((n) => n + 1)}>Újrapróbálás</button>
          <a className="btn secondary" href={BASE} target="_blank" rel="noreferrer">jobbmintatv.pro megnyitása</a>
        </div>
      </div>}

      {data && (
        <>
          {data.trendingSeries.length > 0 && (
            <section className="section">
              <div className="section-head"><h2>Felkapott sorozatok</h2></div>
              <div className="grid">{data.trendingSeries.map((s) => <ShowCard key={s.id} show={s} onOpen={onOpen} />)}</div>
            </section>
          )}
          {data.trendingFilms.length > 0 && (
            <section className="section">
              <div className="section-head"><h2>Felkapott filmek</h2></div>
              <div className="grid">{data.trendingFilms.map((s) => <ShowCard key={s.id} show={s} onOpen={onOpen} />)}</div>
            </section>
          )}
          <section className="section">
            <div className="section-head"><h2>Friss</h2><p>a főoldalról</p></div>
            {data.latest.length === 0 ? <div className="empty">Nincs betölthető tartalom.</div> :
              <div className="grid">{data.latest.map((s) => <ShowCard key={s.id} show={s} onOpen={onOpen} />)}</div>}
          </section>
        </>
      )}

      {!loading && !err && !data && <div className="empty">Nincs adat.</div>}
    </>
  );
}

function SearchView({ query, onOpen, onSearch }: { query: string; onOpen: (s: ShowSummary) => void; onSearch: (q: string) => void }) {
  const [q, setQ] = useState(query);
  const [res, setRes] = useState<ShowSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setQ(query);
    if (!query.trim()) { setRes([]); setLoading(false); setErr(null); return; }
    let dead = false;
    setLoading(true); setErr(null);
    searchShows(query).then((r) => { if (!dead) { setRes(r); setLoading(false); } }).catch((e) => { if (!dead) { setErr(String(e.message || e)); setLoading(false); } });
    return () => { dead = true; };
  }, [query]);

  return (
    <>
      <form className="searchbar" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onSearch(q.trim()); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Keresés sorozat / film..." aria-label="Keresés" autoFocus />
        <button type="submit">Keresés</button>
      </form>
      {loading && <div className="loading">Keresés: „{query}”...</div>}
      {err && <div className="error">Keresési hiba: {err}
        <div className="notice">A publikus CORS proxyk néha 408/timeout-ot adnak. Próbáld újra, vagy nyisd meg a keresést közvetlenül a jobbmintatv.pro-n, majd illeszd be a sorozat linkjét a főoldalon.</div>
        <div style={{marginTop:10, display:'flex', gap:8, flexWrap:'wrap'}}>
          <button className="btn" onClick={() => onSearch(query)}>Újrapróbálás</button>
          <a className="btn secondary" href={BASE} target="_blank" rel="noreferrer">Megnyitás: jobbmintatv.pro</a>
        </div>
      </div>}
      {!loading && res && (
        res.length === 0 ? <div className="empty">Nincs találat erre: „{query}”. <div className="notice">Tipp: próbáld a magyar címet, vagy nyisd meg a keresést a jobbmintatv.pro-n, majd másold ide a linkjét.</div>
          <div style={{marginTop:10}}><a className="btn secondary" href={BASE} target="_blank" rel="noreferrer">Keresés a weboldalon</a></div>
        </div>
        : <>
            <div className="section-head"><h2>Találatok</h2><p>{res.length} db</p></div>
            <div className="grid">{res.map((s) => <ShowCard key={s.id} show={s} onOpen={onOpen} />)}</div>
          </>
      )}
    </>
  );
}

function ShowView({ slug }: { slug: string }) {
  const [detail, setDetail] = useState<ShowDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [openSeason, setOpenSeason] = useState<number | null>(null);
  const progress = useProgress(slug);

  useEffect(() => {
    let dead = false;
    setLoading(true); setErr(null); setDetail(null);
    fetchShowDetail(showUrl(slug)).then((d) => {
      if (dead) return;
      setDetail(d);
      upsertShow({ slug: d.id, title: d.title, kind: d.kind, cover: d.cover, url: d.url });
      if (d.seasons.length > 0) setOpenSeason(d.seasons[d.seasons.length - 1].number);
      setLoading(false);
    }).catch((e) => { if (!dead) { setErr(String(e.message || e)); setLoading(false); } });
    return () => { dead = true; };
  }, [slug]);

  const totalEps = useMemo(() => detail?.seasons.reduce((a, s) => a + s.episodes.length, 0) || 0, [detail]);
  const watchedEps = progress ? Object.keys(progress.watched).length : 0;

  const meta = detail ? { title: detail.title, kind: detail.kind, cover: detail.cover, url: detail.url } : null;

  return (
    <>
      <button className="back" onClick={() => history.length > 1 ? history.back() : nav('/')}>← Vissza</button>
      {loading && <div className="loading">Betöltés...</div>}
      {err && <div className="error">Nem sikerült betölteni. ({err}) <div style={{marginTop:10}}><a className="btn secondary" href={showUrl(slug)} target="_blank" rel="noreferrer">Megnyitás a jobbmintatv.pro-n</a></div></div>}
      {detail && (
        <>
          <div className="detail-hero">
            <div className="detail-poster">
              {detail.cover ? <img src={detail.cover} alt="" /> : <div className="ph" style={{height:'100%',display:'flex',alignItems:'center',justifyContent:'center',color:'#556'}}>🎬</div>}
            </div>
            <div className="detail-info">
              <h1>{detail.title}</h1>
              <div className="meta">
                <span>{detail.kind === 'film' ? 'Film' : 'Sorozat'}</span>
                {detail.year && <span>{detail.year}</span>}
                {detail.imdb && <span>IMDb {detail.imdb}</span>}
                {totalEps > 0 && <span>{watchedEps}/{totalEps} nézve</span>}
              </div>
              {detail.description && <div className="desc">{detail.description}</div>}
              <div className="detail-actions">
                <a className="btn" href={detail.url} target="_blank" rel="noreferrer">Megnyitás a JMATV-n</a>
                <button className="btn secondary" onClick={() => { if (meta) toggleFavorite(slug); }}>
                  {progress?.favorite ? '★ Kedvenc' : '☆ Kedvenc'}
                </button>
              </div>
            </div>
          </div>

          {detail.kind === 'film' && (
            <div className="empty">
              Ez egy film. A lejátszáshoz nyisd meg a jobbmintatv.pro-n.
              <div style={{marginTop:12}}><a className="btn" href={detail.url} target="_blank" rel="noreferrer">Film megnyitása</a></div>
            </div>
          )}

          {detail.seasons.length > 0 && (
            <div className="seasons">
              {detail.seasons.map((season) => {
                const keys = season.episodes.map((e) => episodeId(e.season, e.episode));
                const allWatched = keys.length > 0 && keys.every((k) => progress?.watched[k]);
                const watchedIn = keys.filter((k) => progress?.watched[k]).length;
                const open = openSeason === season.number;
                return (
                  <div className="season" key={season.number}>
                    <button className="season-head" onClick={() => setOpenSeason(open ? null : season.number)}>
                      <span className="chev">{open ? '▾' : '▸'}</span>
                      <span className="name">{season.number}. évad</span>
                      <span className="count">{watchedIn}/{season.episodes.length || '?'}</span>
                      {season.episodes.length > 0 && meta && (
                        <span className="mark" onClick={(e) => { e.stopPropagation(); markSeason(slug, keys, !allWatched, meta); }}>
                          {allWatched ? 'Mind pipálva' : 'Mind nézve'}
                        </span>
                      )}
                    </button>
                    {open && (
                      <div className="episodes">
                        {season.episodes.length === 0 ? (
                          <div className="notice">Nem sikerült az epizódlistát kinyerni. <a href={`${BASE}/online/${encodeURIComponent(slug)}/${season.number}_evad/`} target="_blank" rel="noreferrer" style={{color:'#a5b4fc'}}>Évad megnyitása →</a></div>
                        ) : season.episodes.map((ep) => {
                          const k = episodeId(ep.season, ep.episode);
                          const w = !!progress?.watched[k];
                          return (
                            <div className={`ep ${w ? 'watched' : ''}`} key={k}>
                              <button className="ep-check" onClick={() => meta && toggleEpisode(slug, k, meta)} aria-label={w ? 'Megnézettnek jelölve' : 'Megjelölés nézettként'}>
                                {w ? <IconCheck /> : ''}
                              </button>
                              <div className="ep-main">
                                <div className="ep-title">{ep.episode}. rész</div>
                                <div className="ep-sub">{season.number}. évad • {w ? 'nézve' : 'nem nézett'}</div>
                              </div>
                              <a className="ep-play" href={ep.url} target="_blank" rel="noreferrer" aria-label="Lejátszás" title="Megnyitás a jobbmintatv.pro-n">
                                <IconPlay />
                              </a>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && detail.seasons.length === 0 && detail.kind !== 'film' && (
            <div className="empty">Nem találtam évad/epizód listát ezen az oldalon. <div style={{marginTop:10}}><a className="btn secondary" href={detail.url} target="_blank" rel="noreferrer">Megnyitás a JMATV-n</a></div></div>
          )}
        </>
      )}
    </>
  );
}

function MyView({ onOpen }: { onOpen: (slug: string) => void }) {
  const all = useAllProgress();
  const [tab, setTab] = useState<'all' | 'fav'>('all');
  const list = tab === 'fav' ? all.filter((p) => p.favorite) : all;
  return (
    <>
      <div className="section-head"><h2>Saját listám</h2><p>{all.length} sorozat/film</p></div>
      <div className="chip-row">
        <button className={`chip ${tab==='all'?'active':''}`} onClick={() => setTab('all')}>Mind</button>
        <button className={`chip ${tab==='fav'?'active':''}`} onClick={() => setTab('fav')}>Kedvencek</button>
      </div>
      {list.length === 0 ? (
        <div className="empty">Még nincs semmi itt. Keress egy sorozatot és pipáld ki a részeket.</div>
      ) : (
        <div className="grid">
          {list.map((p) => (
            <button className="card" key={p.slug} onClick={() => onOpen(p.slug)}>
              <div className="poster">
                {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <div className="ph">🎬</div>}
                <span className="badge kind">{p.kind === 'film' ? 'Film' : 'Sorozat'}</span>
                {Object.keys(p.watched).length > 0 && <div className="progress-bar"><span style={{width:'100%'}} /></div>}
              </div>
              <div className="card-body">
                <div className="card-title">{p.title}</div>
                <div className="card-meta"><span>{Object.keys(p.watched).length} rész nézve</span>{p.favorite ? <span>★</span> : null}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      <div className="notice" style={{marginTop:16}}>A nézettség ezen az eszközön van mentve (localStorage). Nem szinkronizál a jobbmintatv.pro fiókkal.</div>
    </>
  );
}

export default function App() {
  const route = useRoute();

  const openShow = (s: ShowSummary) => {
    upsertShow({ slug: s.id, title: s.title, kind: s.kind, cover: s.cover, url: s.url });
    nav(`/show/${encodeURIComponent(s.id)}`);
  };
  const openSlug = (slug: string) => nav(`/show/${encodeURIComponent(slug)}`);
  const onSearch = (q: string) => nav(`/search?q=${encodeURIComponent(q)}`);

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => nav('/')}>
          <span className="logo">▶</span>
          <span>JMA TV <small>tracker</small></span>
        </button>
        <div className="spacer" />
        <a className="pill" href={BASE} target="_blank" rel="noreferrer">jobbmintatv.pro ↗</a>
      </header>

      <main className="main">
        {route.name === 'home' && <HomeView onOpen={openShow} onSearch={onSearch} />}
        {route.name === 'search' && <SearchView query={route.q} onOpen={openShow} onSearch={onSearch} />}
        {route.name === 'show' && <ShowView slug={route.slug} />}
        {route.name === 'my' && <MyView onOpen={openSlug} />}
      </main>

      <nav className="bottom-nav" aria-label="Navigáció">
        <button className={`nav-item ${route.name === 'home' ? 'active' : ''}`} onClick={() => nav('/')}>
          <span className="ico">⌂</span><span>Főoldal</span>
        </button>
        <button className={`nav-item ${route.name === 'search' ? 'active' : ''}`} onClick={() => nav('/search?q=')}>
          <span className="ico">⌕</span><span>Keresés</span>
        </button>
        <button className={`nav-item ${route.name === 'my' ? 'active' : ''}`} onClick={() => nav('/my')}>
          <span className="ico">☰</span><span>Listám</span>
        </button>
        <a className="nav-item" href={BASE} target="_blank" rel="noreferrer">
          <span className="ico">↗</span><span>JMATV</span>
        </a>
      </nav>
    </div>
  );
}
