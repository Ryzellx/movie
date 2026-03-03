const RAW_API_BASE = import.meta.env.VITE_API_BASE_URL || "";
const API_BASE = String(RAW_API_BASE).replace(/\/+$/, "");

const DEFAULT_TIMEOUT_MS = 20000;
const FRONTEND_CACHE_PREFIX = "drakorx_cache_v1";
const memoryCache = new Map();
const inflightRequests = new Map();

export const ANIME_PROVIDER = "drakorkita";
export const MANGA_PROVIDER = "";
const WESTERN_TITLE_HINTS = [
  /stranger things/i,
  /welcome to derry/i,
  /\bthe walking dead\b/i,
  /\bgame of thrones\b/i,
  /\bhouse of the dragon\b/i,
  /\bbreaking bad\b/i,
  /\bthe last of us\b/i,
  /\bthe boys\b/i,
  /\bdaredevil\b/i,
  /\bmarvel\b/i,
  /\bdc\b/i,
];

function toSafeText(value, fallback = "") {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return fallback;
}

function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    search.set(key, String(value));
  });
  const raw = search.toString();
  return raw ? `?${raw}` : "";
}

function normalizeExternalUrl(url) {
  const value = toSafeText(url).trim().replace(/\\\//g, "/");
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`;
  return "";
}

function sanitizeEndpoint(value) {
  let raw = toSafeText(value).trim();
  if (!raw) return "";

  try {
    if (/^https?:\/\//i.test(raw)) {
      const parsed = new URL(raw);
      raw = parsed.pathname || raw;
    }
  } catch {
    // keep raw as-is
  }

  raw = raw
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .replace(/^drakorkita\//i, "")
    .replace(/^detail\//i, "")
    .replace(/^drakorkita\/detail\//i, "");

  const marker = "/detail/";
  if (raw.includes(marker)) {
    raw = raw.slice(raw.indexOf(marker) + marker.length);
  }

  raw = raw.split("?")[0].split("#")[0];
  return raw.replace(/^\/+|\/+$/g, "");
}

function parseEpisodeNumber(value) {
  const text = toSafeText(value);
  if (!text) return null;
  const match = text.match(/(\d+)/);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) ? num : null;
}

function parseNumberish(value) {
  const text = toSafeText(value).replace(",", ".");
  const match = text.match(/(\d+(\.\d+)?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  return Number.isFinite(num) ? num : null;
}

function inferCoverLabel(item = {}) {
  const title = toSafeText(item?.title || item?.name || "");
  const titleAlt = toSafeText(item?.title_alt || item?.titleAlt || "");
  if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(titleAlt)) return "Film";
  if (WESTERN_TITLE_HINTS.some((pattern) => pattern.test(title))) return "Western";
  return "Film";
}

function buildCacheKey(url) {
  return `${FRONTEND_CACHE_PREFIX}:${url}`;
}

function readCachedValue(cacheKey) {
  const now = Date.now();
  const inMemory = memoryCache.get(cacheKey);
  if (inMemory && inMemory.expiresAt > now) return inMemory.value;

  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.expiresAt <= now) {
      localStorage.removeItem(cacheKey);
      return null;
    }
    memoryCache.set(cacheKey, parsed);
    return parsed.value;
  } catch {
    return null;
  }
}

function writeCachedValue(cacheKey, value, ttlMs) {
  const entry = {
    value,
    expiresAt: Date.now() + Math.max(ttlMs, 1000),
  };
  memoryCache.set(cacheKey, entry);
  try {
    localStorage.setItem(cacheKey, JSON.stringify(entry));
  } catch {
    // ignore storage quota/unavailable
  }
}

async function fetchJson(path, params = {}, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS, cacheTtlMs = 0) {
  if (!API_BASE) {
    throw new Error("VITE_API_BASE_URL belum diatur.");
  }

  const url = `${API_BASE}${path}${toQuery(params)}`;
  const cacheKey = buildCacheKey(url);
  const method = String(init?.method || "GET").toUpperCase();
  const canUseCache = method === "GET" && cacheTtlMs > 0;

  if (canUseCache) {
    const cached = readCachedValue(cacheKey);
    if (cached != null) return cached;
    const inflight = inflightRequests.get(cacheKey);
    if (inflight) return inflight;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const networkRequest = (async () => {
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          ...(init.headers || {}),
        },
      });

      if (!response.ok) {
        throw new Error(`Permintaan gagal (${response.status}).`);
      }

      const payload = await response.json();
      if (canUseCache) writeCachedValue(cacheKey, payload, cacheTtlMs);
      return payload;
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error("Koneksi timeout. Coba lagi.");
      }
      if (canUseCache) {
        const stale = readCachedValue(cacheKey);
        if (stale != null) return stale;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (canUseCache) inflightRequests.delete(cacheKey);
    }
  })();

  if (canUseCache) inflightRequests.set(cacheKey, networkRequest);

  return networkRequest;
}

function normalizeDrakorItem(item) {
  if (!item || typeof item !== "object") return null;

  const endpoint = sanitizeEndpoint(item.endpoint || item.slug || item.id);
  const title = toSafeText(item.title || item.name || "Untitled Film").trim() || "Untitled Film";
  const poster = normalizeExternalUrl(item.thumbnail || item.poster || item.image || "");
  const episodes = parseEpisodeNumber(item.eps || "");
  const quality = toSafeText(item.quality).trim();
  const status = [toSafeText(item.time), quality, toSafeText(item.updated_at)].filter(Boolean).join(" | ");

  return {
    ...item,
    id: endpoint || title,
    animeId: endpoint || title,
    animeSlug: endpoint,
    episodeSlug: endpoint,
    mediaType: "anime",
    source: ANIME_PROVIDER,
    coverLabel: inferCoverLabel(item),
    title,
    poster,
    synopsis: toSafeText(item.synopsis || ""),
    score: parseNumberish(item.rating || item.score),
    rank: null,
    status,
    episodes,
    episodesText: episodes ? `${episodes} eps` : quality || toSafeText(item.time) || "Episode tersedia",
  };
}

function dedupeByAnimeId(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((item) => {
    const id = toSafeText(item?.animeId || item?.id);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function pickListArray(payload) {
  if (Array.isArray(payload?.datas)) return payload.datas;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function parseEpisodeToken(token) {
  const raw = sanitizeEndpoint(token);
  const match = raw.match(/^(.*)__ep_(\d+)$/i);
  if (!match) return { endpoint: raw, number: null };
  return {
    endpoint: match[1] || "",
    number: Number.parseInt(match[2], 10) || null,
  };
}

export function extractList(payload) {
  return pickListArray(payload).map(normalizeDrakorItem).filter(Boolean);
}

export function extractMangaList() {
  return [];
}

export function extractGenreList(payload) {
  const list = Array.isArray(payload?.datas) ? payload.datas : [];
  return list
    .map((item) => {
      const name = toSafeText(item?.title || item?.name).trim();
      return {
        name,
        slug: name,
      };
    })
    .filter((item) => item.name && item.slug);
}

export function extractObject(payload) {
  const result = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const endpoint = sanitizeEndpoint(payload?.endpoint || payload?.slug || result?.endpoint || result?.slug || result?.id);
  const normalized = normalizeDrakorItem({
    endpoint,
    title: result?.title,
    thumbnail: result?.thumbnail,
    synopsis: result?.synopsis,
  }) || { animeId: endpoint, animeSlug: endpoint };

  const genres = Array.isArray(result?.genres)
    ? result.genres.map((item) => toSafeText(item?.title || item).trim()).filter(Boolean)
    : [];

  const episodeCount = Array.isArray(result?.episodes) ? result.episodes.length : null;

  return {
    ...normalized,
    animeId: normalized.animeId || endpoint,
    animeSlug: normalized.animeSlug || endpoint,
    title: normalized.title || "Untitled Film",
    poster: normalized.poster || normalizeExternalUrl(result?.thumbnail || ""),
    synopsis: toSafeText(result?.synopsis || normalized.synopsis),
    status: normalized.status || "",
    episodes: episodeCount || normalized.episodes,
    score: normalized.score,
    genre: genres,
    coverLabel: inferCoverLabel({
      title: normalized.title,
      title_alt: result?.title_alt,
    }),
    url: "",
  };
}

export function extractHomeLists(payload) {
  if (payload?.home && typeof payload.home === "object") {
    return {
      spotlight: dedupeByAnimeId(payload.home.spotlight || []).slice(0, 16),
      trending: dedupeByAnimeId(payload.home.trending || []).slice(0, 16),
      latestEpisodes: dedupeByAnimeId(payload.home.latestEpisodes || []).slice(0, 16),
      topAiring: dedupeByAnimeId(payload.home.topAiring || []).slice(0, 16),
      mostPopular: dedupeByAnimeId(payload.home.mostPopular || []).slice(0, 16),
      latestCompleted: dedupeByAnimeId(payload.home.latestCompleted || []).slice(0, 16),
      topUpcoming: dedupeByAnimeId(payload.home.topUpcoming || []).slice(0, 16),
    };
  }

  const list = extractList(payload);
  return {
    spotlight: list.slice(0, 16),
    trending: list.slice(0, 16),
    latestEpisodes: list.slice(0, 16),
    topAiring: list.slice(0, 16),
    mostPopular: list.slice(0, 16),
    latestCompleted: list.slice(0, 16),
    topUpcoming: list.slice(0, 16),
  };
}

export function extractEpisodeList(payload) {
  const rootEndpoint = sanitizeEndpoint(payload?.endpoint || payload?.slug || payload?.animeId);

  const drakorEpisodes = Array.isArray(payload?.data?.episodes) ? payload.data.episodes : [];
  const isSingleMovie = drakorEpisodes.length === 1;
  if (drakorEpisodes.length > 0) {
    return drakorEpisodes.map((episode, index) => {
      const number = index + 1;
      const episodeId = `${rootEndpoint}__ep_${number}`;
      const title = isSingleMovie ? "MOVIE" : toSafeText(episode?.title).trim() || `Episode ${number}`;
      const resolutions = Array.isArray(episode?.resolutions)
        ? episode.resolutions
            .map((item, resIdx) => {
              const url = normalizeExternalUrl(item?.src || item?.url || item?.file || "");
              if (!url) return null;
              return {
                id: `${episodeId}_res_${resIdx + 1}`,
                quality: toSafeText(item?.resolution).trim() || `Q${resIdx + 1}`,
                url,
              };
            })
            .filter(Boolean)
        : [];

      return {
        ...episode,
        id: episodeId,
        episodeId,
        number,
        title,
        animeId: rootEndpoint,
        animeSlug: rootEndpoint,
        resolutions,
      };
    });
  }

  const oldList = Array.isArray(payload?.result?.episode)
    ? payload.result.episode
    : Array.isArray(payload?.data?.episodes)
    ? payload.data.episodes
    : [];
  const isOldSingleMovie = oldList.length === 1;

  return oldList
    .map((episode) => {
      const episodeId = toSafeText(episode?.slug || episode?.episodeId || episode?.id);
      const number = parseEpisodeNumber(episode?.episode || episode?.subtitle || episode?.name || episodeId);
      const title = isOldSingleMovie
        ? "MOVIE"
        : toSafeText(episode?.subtitle) || toSafeText(episode?.name) || (number ? `Episode ${number}` : "Episode");

      return {
        ...episode,
        id: episodeId || title,
        episodeId,
        number,
        title,
        animeId: toSafeText(episode?.root || rootEndpoint || ""),
        animeSlug: toSafeText(episode?.root || rootEndpoint || ""),
      };
    })
    .filter((item) => item.episodeId || item.id);
}

export function extractCharacterList() {
  return [];
}

export function extractStreamingLinks() {
  return [];
}

export function extractVideoList() {
  return [];
}

export function extractRecommendationList() {
  return [];
}

function mapEpisodeToSourceList(episode, selectedServerName = "") {
  const resolutions = Array.isArray(episode?.resolutions) ? episode.resolutions : [];
  if (!resolutions.length) return [];

  const wanted = toSafeText(selectedServerName).trim().toLowerCase();
  const exact = wanted
    ? resolutions.filter((item) => toSafeText(item?.quality).trim().toLowerCase() === wanted)
    : [];

  const list = exact.length > 0 ? exact : resolutions;

  const seen = new Set();
  return list
    .map((item, index) => {
      const url = normalizeExternalUrl(item?.url);
      if (!url || seen.has(url)) return null;
      seen.add(url);
      return {
        quality: toSafeText(item?.quality || `Source ${index + 1}`),
        url,
      };
    })
    .filter(Boolean);
}

export const api = {
  getHome: async () => {
    const [updated, ongoing, series, moviePage1, movieNewest, moviePage2] = await Promise.allSettled([
      fetchJson("/drakorkita/series/updated", {}, {}, DEFAULT_TIMEOUT_MS, 120000),
      fetchJson("/drakorkita/series/ongoing", { page: 1 }, {}, DEFAULT_TIMEOUT_MS, 120000),
      fetchJson("/drakorkita/series", { page: 1 }, {}, DEFAULT_TIMEOUT_MS, 120000),
      fetchJson("/drakorkita/movie", { page: 1 }, {}, DEFAULT_TIMEOUT_MS, 120000),
      fetchJson("/drakorkita/movie/newest", {}, {}, DEFAULT_TIMEOUT_MS, 120000),
      fetchJson("/drakorkita/movie", { page: 2 }, {}, DEFAULT_TIMEOUT_MS, 120000),
    ]);

    const updatedList = extractList(updated.status === "fulfilled" ? updated.value : {});
    const ongoingList = extractList(ongoing.status === "fulfilled" ? ongoing.value : {});
    const seriesList = extractList(series.status === "fulfilled" ? series.value : {});
    const movieList = extractList(moviePage1.status === "fulfilled" ? moviePage1.value : {});
    const newestMovieList = extractList(movieNewest.status === "fulfilled" ? movieNewest.value : {});
    const moviePage2List = extractList(moviePage2.status === "fulfilled" ? moviePage2.value : {});

    const mergeUnique = (...lists) => dedupeByAnimeId(lists.flat());
    const removeByIds = (list, ids) => list.filter((item) => !ids.has(toSafeText(item?.animeId || item?.id)));

    const spotlightIds = new Set(ongoingList.map((item) => toSafeText(item?.animeId || item?.id)));
    const trendingDrakor = removeByIds(mergeUnique(seriesList, updatedList), spotlightIds);
    const trendingIds = new Set(trendingDrakor.map((item) => toSafeText(item?.animeId || item?.id)));
    const latestIds = new Set(updatedList.map((item) => toSafeText(item?.animeId || item?.id)));
    const popularExcludeIds = new Set([...spotlightIds, ...trendingIds, ...latestIds]);
    const mostPopularUnique = removeByIds(mergeUnique(seriesList, ongoingList, updatedList), popularExcludeIds);
    const upcomingMovies = removeByIds(mergeUnique(moviePage2List, newestMovieList, movieList), trendingIds);

    return {
      home: {
        spotlight: ongoingList,
        trending: trendingDrakor.length ? trendingDrakor : seriesList,
        latestEpisodes: updatedList,
        topAiring: ongoingList,
        mostPopular: mostPopularUnique.length ? mostPopularUnique : removeByIds(seriesList, new Set([...spotlightIds, ...trendingIds])),
        latestCompleted: newestMovieList,
        topUpcoming: upcomingMovies.length ? upcomingMovies : newestMovieList,
      },
    };
  },

  searchAnime: (query, page = 1) =>
    fetchJson(
      "/drakorkita/search",
      { query: query || "", s: query || "", page },
      {},
      DEFAULT_TIMEOUT_MS,
      180000
    ),

  getSearchSuggestions: () => Promise.resolve({ data: [] }),
  getAzList: () => Promise.resolve({ data: [] }),
  getAnimeQtip: () => Promise.resolve({ data: {} }),
  getCategoryAnime: () => Promise.resolve({ data: [] }),
  getGenres: () => fetchJson("/drakorkita/genres", {}, {}, DEFAULT_TIMEOUT_MS, 21600000),
  getGenreAnime: (slug, page = 1) =>
    fetchJson(`/drakorkita/genres/${encodeURIComponent(slug || "")}`, { page }, {}, DEFAULT_TIMEOUT_MS, 300000),
  getProducerAnime: () => Promise.resolve({ data: [] }),
  getSchedule: () => Promise.resolve({ data: [] }),
  getNextEpisodeSchedule: () => Promise.resolve({ data: {} }),

  getAnimeDetail: async (animeId) => {
    const endpoint = parseEpisodeToken(animeId).endpoint;
    if (!endpoint) {
      return { message: "invalid endpoint", data: {}, endpoint: "", slug: "" };
    }
    const payload = await fetchJson(`/drakorkita/detail/${encodeURIComponent(endpoint)}`, {}, {}, DEFAULT_TIMEOUT_MS, 300000);
    return {
      ...(payload || {}),
      endpoint,
      slug: endpoint,
    };
  },

  getAnimeEpisodes: (animeId) => api.getAnimeDetail(animeId),

  getAnimeCharacters: () => Promise.resolve({ data: [] }),
  getAnimeStreaming: () => Promise.resolve({ data: [] }),
  getAnimeVideos: () => Promise.resolve({ data: [] }),
  getAnimeRecommendations: () => Promise.resolve({ data: [] }),

  getEpisodeServers: async (animeEpisodeId) => {
    const parsed = parseEpisodeToken(animeEpisodeId);
    const detailPayload = await api.getAnimeDetail(parsed.endpoint);
    const episodes = extractEpisodeList(detailPayload);
    const picked =
      episodes.find((item) => item.episodeId === animeEpisodeId) ||
      episodes.find((item) => Number(item.number) === Number(parsed.number)) ||
      episodes[0] ||
      null;

    const servers = Array.isArray(picked?.resolutions)
      ? picked.resolutions.map((item, idx) => ({
          serverName: toSafeText(item?.quality || `Server ${idx + 1}`),
          serverId: toSafeText(item?.quality || `Server ${idx + 1}`),
          name: toSafeText(item?.quality || `Server ${idx + 1}`),
        }))
      : [];

    return {
      data: {
        sub: servers.length ? servers : [{ serverName: "default", serverId: "default", name: "default" }],
        dub: [],
        raw: [],
      },
      payload: detailPayload,
    };
  },

  getEpisodeSources: async ({ animeEpisodeId, server = "" }) => {
    const parsed = parseEpisodeToken(animeEpisodeId);
    const detailPayload = await api.getAnimeDetail(parsed.endpoint);
    const episodes = extractEpisodeList(detailPayload);
    const picked =
      episodes.find((item) => item.episodeId === animeEpisodeId) ||
      episodes.find((item) => Number(item.number) === Number(parsed.number)) ||
      episodes[0] ||
      null;

    const sources = mapEpisodeToSourceList(picked, server);

    return {
      data: {
        sources,
      },
    };
  },

  getTopManga: () => Promise.resolve({ data: [] }),
  searchManga: () => Promise.resolve({ data: [] }),
  getMangaDetail: () => Promise.resolve({ data: {} }),
  getMangaCharacters: () => Promise.resolve({ data: [] }),
  getMangaRecommendations: () => Promise.resolve({ data: [] }),
};
