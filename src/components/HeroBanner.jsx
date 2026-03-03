import { Link } from "react-router-dom";

function toSafeText(value, fallback = "") {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return fallback;
}

function toAnimePath(anime) {
  const source = toSafeText(anime?.source);
  const animeId = toSafeText(anime?.animeId || anime?.id);
  const slug = toSafeText(anime?.animeSlug);
  if (!animeId) return "#";
  if (source) {
    return `/anime/${encodeURIComponent(source)}/${encodeURIComponent(animeId)}${
      slug ? `?slug=${encodeURIComponent(slug)}` : ""
    }`;
  }
  return `/anime/${encodeURIComponent(animeId)}`;
}

export default function HeroBanner({ anime }) {
  const title = toSafeText(anime?.title, toSafeText(anime?.name, "Welcome to ZeFlix"));
  const itemId = anime?.animeId || anime?.id || "";
  const image = toSafeText(anime?.poster, toSafeText(anime?.thumbnail, toSafeText(anime?.image, "")));
  const fallbackMeta = [toSafeText(anime?.episodesText), toSafeText(anime?.status), toSafeText(anime?.season)]
    .filter(Boolean)
    .join(" • ");
  const description =
    toSafeText(anime?.synopsis) ||
    toSafeText(anime?.description) ||
    toSafeText(anime?.plot) ||
    (fallbackMeta ? `${title} • ${fallbackMeta}` : `${title} sedang populer minggu ini.`);

  const detailPath = toAnimePath(anime);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/70 animate-fade-in">
      {image ? (
        <img src={image} alt={title} className="h-56 w-full object-cover opacity-60 sm:h-72 lg:h-96" />
      ) : (
        <div className="h-56 w-full bg-gradient-to-r from-zinc-950 via-zinc-800 to-zinc-900 sm:h-72 lg:h-96" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/75 to-zinc-950/30" />
      <div className="absolute inset-0 flex max-w-3xl flex-col justify-end p-4 sm:p-6 lg:p-8">
        <p className="mb-2 inline-flex w-fit rounded-full bg-red-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-200">
          Featured Pick
        </p>
        <h1 className="font-heading text-2xl font-bold text-white sm:text-4xl lg:text-5xl">{title}</h1>
        <p className="mt-3 line-clamp-3 max-w-2xl text-sm text-zinc-200 sm:line-clamp-none sm:text-base">{description}</p>
        {itemId ? (
          <Link
            to={detailPath}
            state={{ anime }}
            className="mt-5 inline-flex w-fit rounded-full bg-gradient-to-r from-red-700 to-red-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Lihat Detail
          </Link>
        ) : null}
      </div>
    </section>
  );
}