import { useEffect, useState } from 'react';
import type { ShowProgress, WatchedEntry } from '../types';

const KEY = 'jmatv.progress.v1';

type DB = Record<string, ShowProgress>;

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    return JSON.parse(raw) as DB;
  } catch {
    return {};
  }
}

function save(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

let state: DB = load();
const listeners = new Set<() => void>();

function emit() { for (const l of listeners) l(); }

export function getProgress(slug: string): ShowProgress | undefined { return state[slug]; }
export function getAllProgress(): ShowProgress[] {
  return Object.values(state).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertShow(base: { slug: string; title: string; kind: 'sorozat' | 'film'; cover: string; url: string }) {
  const prev = state[base.slug];
  state = { ...state, [base.slug]: { ...prev, ...base, watched: prev?.watched || {}, updatedAt: Date.now() } };
  save(state); emit();
}

export function toggleEpisode(slug: string, episodeKey: string, meta?: { title: string; kind: 'sorozat' | 'film'; cover: string; url: string }) {
  const prev = state[slug] || (meta ? { slug, title: meta.title, kind: meta.kind, cover: meta.cover, url: meta.url, watched: {}, updatedAt: Date.now() } : undefined);
  if (!prev) return;
  const watched = { ...prev.watched };
  if (watched[episodeKey]) delete watched[episodeKey];
  else watched[episodeKey] = { id: episodeKey, at: Date.now() } as WatchedEntry;
  const lastWatched = Object.values(watched).sort((a, b) => b.at - a.at)[0]?.id;
  state = { ...state, [slug]: { ...prev, watched, lastWatched, updatedAt: Date.now() } };
  save(state); emit();
}

export function markSeason(slug: string, keys: string[], watched: boolean, meta: { title: string; kind: 'sorozat' | 'film'; cover: string; url: string }) {
  const prev = state[slug] || { slug, ...meta, watched: {}, updatedAt: Date.now() };
  const nextWatched = { ...prev.watched };
  for (const k of keys) {
    if (watched) nextWatched[k] = { id: k, at: Date.now() };
    else delete nextWatched[k];
  }
  const lastWatched = Object.values(nextWatched).sort((a, b) => b.at - a.at)[0]?.id;
  state = { ...state, [slug]: { ...prev, ...meta, watched: nextWatched, lastWatched, updatedAt: Date.now() } };
  save(state); emit();
}

export function toggleFavorite(slug: string) {
  const prev = state[slug];
  if (!prev) return;
  state = { ...state, [slug]: { ...prev, favorite: !prev.favorite, updatedAt: Date.now() } };
  save(state); emit();
}

export function clearShow(slug: string) {
  const { [slug]: _, ...rest } = state;
  state = rest; save(state); emit();
}

export function useProgress(slug?: string): ShowProgress | undefined {
  const [, n] = useState(0);
  useEffect(() => { const l = () => n((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return slug ? state[slug] : undefined;
}

export function useAllProgress(): ShowProgress[] {
  const [, n] = useState(0);
  useEffect(() => { const l = () => n((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return getAllProgress();
}

export function watchedCount(p: ShowProgress | undefined): number { return p ? Object.keys(p.watched).length : 0; }
