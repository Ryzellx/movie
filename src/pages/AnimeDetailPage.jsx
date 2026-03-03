import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ANIME_PROVIDER,
  api,
  extractCharacterList,
  extractEpisodeList,
  extractObject,
  extractRecommendationList,
} from "../lib/api";

const ANDROID_NOTIFY_SUBS_KEY = "drakorx_android_notify_v1";
const WATCHLIST_KEY = "drakorx_watchlist_v1";

function parseNumberish(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").replace(",", ".");
  const match = text.match(/(\d+(\.\d+)?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  return Number.isFinite(num) ? num : null;
}

function getEpisodeNumber(episode) {
  const num = Number(episode?.number);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function sortEpisodesAscending(list = []) {
  return [...list].sort((a, b) => {
    const aNum = getEpisodeNumber(a);
    const bNum = getEpisodeNumber(b);
    if (aNum && bNum) return aNum - bNum;
    if (aNum) return -1;
    if (bNum) return 1;
    return String(a?.title || "").localeCompare(String(b?.title || ""), "id", { sensitivity: "base" });
  });
}

function isAndroidDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent || "");
}

export default function AnimeDetailPage() {
  const { animeId, source } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const clickedAnime = location.state?.anime && typeof location.state.anime === "object" ? location.state.anime : null;
  const slug = new URLSearchParams(location.search).get("slug") || "";
  const rawSource = source || ANIME_PROVIDER;
  const animeSource = rawSource === "hianime" ? ANIME_PROVIDER : rawSource;

  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState({});
  const [episodes, setEpisodes] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [error, setError] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [watchlistEnabled, setWatchlistEnabled] = useState(false);
  const [watchlistMessage, setWatchlistMessage] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError("");

        const [detailRes, episodesRes, charsRes, recRes] = await Promise.allSettled([
          api.getAnimeDetail(animeId, { source: animeSource, slug }),
          api.getAnimeEpisodes(animeId, 1, { source: animeSource, slug }),
          api.getAnimeCharacters(animeId, { source: animeSource, slug }),
          api.getAnimeRecommendations(animeId, { source: animeSource, slug }),
        ]);

        if (!active) return;

        const normalizedDetail =
          detailRes.status === "fulfilled"
            ? extractObject(detailRes.value, "anime")
            : {
                animeId,
                title: String(animeId || "").replace(/[-_]+/g, " ").trim() || animeId,
                source: animeSource,
                synopsis: "",
              };
        const mergedDetail = {
          ...normalizedDetail,
          animeId: normalizedDetail?.animeId || clickedAnime?.animeId || animeId,
          animeSlug: normalizedDetail?.animeSlug || clickedAnime?.animeSlug || "",
          title:
            normalizedDetail?.title && normalizedDetail.title !== "Untitled Film"
              ? normalizedDetail.title
              : clickedAnime?.title || normalizedDetail?.title || String(animeId || ""),
          poster: normalizedDetail?.poster || clickedAnime?.poster || clickedAnime?.thumbnail || "",
          synopsis: normalizedDetail?.synopsis || clickedAnime?.synopsis || "",
          status: normalizedDetail?.status || clickedAnime?.status || "",
          episodes: normalizedDetail?.episodes || clickedAnime?.episodes || null,
        };
        setDetail(mergedDetail);
        const parsedEpisodes = episodesRes.status === "fulfilled" ? extractEpisodeList(episodesRes.value) : [];
        setEpisodes(sortEpisodesAscending(parsedEpisodes));
        setCharacters(charsRes.status === "fulfilled" ? extractCharacterList(charsRes.value) : []);
        setRecommendations(recRes.status === "fulfilled" ? extractRecommendationList(recRes.value, "anime") : []);

        if (detailRes.status === "rejected") {
          setError("Detail film belum lengkap, menampilkan data fallback sementara.");
        }
      } catch (err) {
        setError(err.message || "Gagal load detail film.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [animeId, animeSource, slug, clickedAnime]);

  useEffect(() => {
    const targetAnimeId = String(detail.animeId || animeId || "");
    if (!targetAnimeId) {
      setNotifEnabled(false);
      return;
    }
    try {
      const raw = localStorage.getItem(ANDROID_NOTIFY_SUBS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      setNotifEnabled(Boolean(parsed?.[targetAnimeId]));
    } catch {
      setNotifEnabled(false);
    }
  }, [detail.animeId, animeId]);

  useEffect(() => {
    const targetAnimeId = String(detail.animeId || animeId || "");
    if (!targetAnimeId) {
      setWatchlistEnabled(false);
      return;
    }
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      setWatchlistEnabled(Array.isArray(parsed) && parsed.some((item) => String(item?.animeId || "") === targetAnimeId));
    } catch {
      setWatchlistEnabled(false);
    }
  }, [detail.animeId, animeId]);

  const synopsisText = useMemo(() => detail.synopsis || "No synopsis available.", [detail]);
  const animeSlug = detail.animeSlug || slug;
  const displayScore = useMemo(() => {
    const score = parseNumberish(detail?.score ?? detail?.moreInfo?.malscore ?? detail?.jikan?.score);
    return score == null ? "N/A" : score.toFixed(2);
  }, [detail]);
  const androidOnly = useMemo(() => isAndroidDevice(), []);
  const latestEpisode = useMemo(() => episodes.reduce((max, item) => Math.max(max, getEpisodeNumber(item)), 0), [episodes]);

  const toggleAndroidNotification = async () => {
    setNotifMessage("");

    if (!androidOnly) {
      setNotifMessage("Notifikasi otomatis hanya tersedia di Android.");
      return;
    }
    if (typeof Notification === "undefined") {
      setNotifMessage("Browser ini tidak mendukung notifikasi.");
      return;
    }

    const targetAnimeId = String(detail.animeId || animeId || "");
    if (!targetAnimeId) return;

    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") {
      setNotifMessage("Izin notifikasi ditolak.");
      return;
    }

    try {
      const raw = localStorage.getItem(ANDROID_NOTIFY_SUBS_KEY);
      const subs = raw ? JSON.parse(raw) : {};

      if (subs[targetAnimeId]) {
        delete subs[targetAnimeId];
        localStorage.setItem(ANDROID_NOTIFY_SUBS_KEY, JSON.stringify(subs));
        setNotifEnabled(false);
        setNotifMessage("Notifikasi dimatikan.");
        return;
      }

      subs[targetAnimeId] = {
        animeId: targetAnimeId,
        title: detail.title || animeId,
        poster: detail.poster || "",
        source: animeSource,
        slug: animeSlug,
        lastNotifiedEpisode: latestEpisode,
      };
      localStorage.setItem(ANDROID_NOTIFY_SUBS_KEY, JSON.stringify(subs));
      setNotifEnabled(true);
      setNotifMessage("Notifikasi Android aktif.");
    } catch {
      setNotifMessage("Gagal menyimpan preferensi notifikasi.");
    }
  };

  const toggleWatchlist = () => {
    const targetAnimeId = String(detail.animeId || animeId || "");
    if (!targetAnimeId) return;

    setWatchlistMessage("");
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      const exists = list.some((item) => String(item?.animeId || "") === targetAnimeId);

      let next = list;
      if (exists) {
        next = list.filter((item) => String(item?.animeId || "") !== targetAnimeId);
        setWatchlistEnabled(false);
        setWatchlistMessage("Dihapus dari watchlist.");
      } else {
        const watchlistItem = {
          animeId: targetAnimeId,
          animeSlug: detail.animeSlug || slug || "",
          title: detail.title || animeId,
          poster: detail.poster || "",
          source: animeSource,
          status: detail.status || "",
          episodesText: detail.episodes ? `${detail.episodes} eps` : "Watchlist",
          addedAt: new Date().toISOString(),
        };
        next = [watchlistItem, ...list.filter((item) => String(item?.animeId || "") !== targetAnimeId)].slice(0, 200);
        setWatchlistEnabled(true);
        setWatchlistMessage("Ditambahkan ke watchlist.");
      }

      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
    } catch {
      setWatchlistMessage("Gagal menyimpan watchlist.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/20 border-t-red-500" />
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
      >
        Kembali
      </button>

      <div className="grid gap-6 rounded-3xl border border-white/10 bg-zinc-900/60 p-4 md:grid-cols-[220px,1fr]">
        <div className="overflow-hidden rounded-2xl bg-zinc-800">
          {detail.poster ? <img src={detail.poster} alt={detail.title || "Film"} className="h-full w-full object-cover" /> : null}
        </div>
        <div>
          <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">{detail.title || animeId}</h1>
          <p className="mt-2 text-sm text-zinc-300">{synopsisText}</p>

          <div className="mt-4 grid gap-2 text-xs text-zinc-300 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-black/20 p-2">Status: {detail.status || "Unknown"}</div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-2">Episodes: {detail.episodes || "?"}</div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-2">Score: {displayScore}</div>
          </div>

          <Link
            to={`/watch/${encodeURIComponent(animeSource)}/${encodeURIComponent(detail.animeId || animeId)}${
              animeSlug ? `?slug=${encodeURIComponent(animeSlug)}` : ""
            }`}
            className="mt-4 inline-flex rounded-full bg-gradient-to-r from-red-700 to-red-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Open Streaming Links
          </Link>
          <button
            type="button"
            onClick={toggleAndroidNotification}
            className={`ml-2 mt-4 inline-flex rounded-full border px-4 py-2 text-sm font-semibold transition ${
              notifEnabled
                ? "border-red-300/50 bg-red-400/15 text-red-200 hover:bg-red-400/20"
                : "border-white/20 bg-white/5 text-white hover:bg-white/10"
            }`}
          >
            {notifEnabled ? "Notif Android: ON" : "Aktifkan Notif Android"}
          </button>
          <button
            type="button"
            onClick={toggleWatchlist}
            className={`ml-2 mt-4 inline-flex rounded-full border px-4 py-2 text-sm font-semibold transition ${
              watchlistEnabled
                ? "border-red-300/50 bg-red-400/15 text-red-200 hover:bg-red-400/20"
                : "border-white/20 bg-white/5 text-white hover:bg-white/10"
            }`}
          >
            {watchlistEnabled ? "Watchlist: ON" : "Tambah ke Watchlist"}
          </button>
          {notifMessage ? <p className="mt-2 text-xs text-red-200">{notifMessage}</p> : null}
          {watchlistMessage ? <p className="mt-2 text-xs text-red-200">{watchlistMessage}</p> : null}
        </div>
      </div>

      <div className="rounded-3xl border border-white/10 bg-zinc-900/60 p-4">
        <h2 className="font-heading text-xl font-bold text-white">Episodes</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {episodes.map((episode) => (
            <Link
              key={episode.id || episode.title}
              to={`/watch/${encodeURIComponent(animeSource)}/${encodeURIComponent(detail.animeId || animeId)}${
                animeSlug ? `?slug=${encodeURIComponent(animeSlug)}` : ""
              }${episode.number ? `${animeSlug ? "&" : "?"}ep=${encodeURIComponent(episode.number)}` : ""}${
                episode.episodeId ? `${animeSlug || episode.number ? "&" : "?"}epid=${encodeURIComponent(episode.episodeId)}` : ""
              }`}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white transition hover:border-red-500/60"
            >
              {episode.title}
            </Link>
          ))}
          {episodes.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">
              <p>Daftar episode belum tersedia.</p>
              <Link
                to={`/watch/${encodeURIComponent(animeSource)}/${encodeURIComponent(detail.animeId || animeId)}${
                  animeSlug ? `?slug=${encodeURIComponent(animeSlug)}` : ""
                }`}
                className="inline-flex rounded-full border border-red-300/50 px-3 py-1.5 text-xs font-semibold text-red-100 transition hover:bg-red-300/10"
              >
                Coba Buka Halaman Nonton
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      {characters.length > 0 ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-900/60 p-4">
          <h2 className="font-heading text-xl font-bold text-white">Characters</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {characters.slice(0, 12).map((character) => (
              <div key={character.id} className="rounded-2xl border border-white/10 bg-black/20 p-2">
                {character.image ? (
                  <img src={character.image} alt={character.name} className="aspect-[3/4] w-full rounded-lg object-cover" />
                ) : null}
                <p className="mt-2 line-clamp-2 text-xs font-semibold text-white">{character.name}</p>
                <p className="text-[11px] text-zinc-400">{character.role || "Character"}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {recommendations.length > 0 ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-900/60 p-4">
          <h2 className="font-heading text-xl font-bold text-white">Recommendations</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {recommendations.slice(0, 10).map((item) => (
              <Link
                key={item.animeId}
                to={`/anime/${encodeURIComponent(item.source || animeSource)}/${encodeURIComponent(item.animeId)}${
                  item.animeSlug ? `?slug=${encodeURIComponent(item.animeSlug)}` : ""
                }`}
                className="rounded-xl border border-white/10 bg-black/20 p-2"
              >
                {item.poster ? <img src={item.poster} alt={item.title} className="aspect-[3/4] w-full rounded-lg object-cover" /> : null}
                <p className="mt-2 line-clamp-2 text-xs font-semibold text-white">{item.title}</p>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
