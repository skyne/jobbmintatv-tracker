export type Kind = 'sorozat' | 'film';

export interface ShowSummary {
  id: string; // slug, e.g. "Jobaratok"
  title: string;
  kind: Kind;
  year?: string;
  imdb?: string;
  cover: string; // absolute url
  url: string; // absolute url
}

export interface Episode {
  season: number;
  episode: number;
  url: string; // absolute
  title?: string;
}

export interface Season {
  number: number;
  episodes: Episode[];
}

export interface ShowDetail extends ShowSummary {
  description?: string;
  originalTitle?: string;
  seasons: Season[]; // empty for films
}

export interface WatchedEntry {
  id: string; // "s{season}e{episode}"
  at: number; // epoch ms
}

export interface ShowProgress {
  slug: string;
  title: string;
  kind: Kind;
  cover: string;
  url: string;
  watched: Record<string, WatchedEntry>;
  lastWatched?: string; // episode id
  updatedAt: number;
  favorite?: boolean;
}
