import { currentFront } from "./management.js";
import { publicByline } from "./blog.js";
import { mailReady } from "./operations.js";
import { googleReady } from "./google.js";
export function catalogRoute({ db, check, publicWork, editionInfo, safeUser }) {
  const env = process.env;
  return async (r, s) => {
    const paged = r.query.pagina !== undefined;
    const page = Number(r.query.pagina ?? 1);
    check(
      Number.isSafeInteger(page) && page > 0 && page <= 100000,
      400,
      "Página no válida",
    );
    const all = r.query.ambito === "todo";
    const where = paged && !all ? { ...publicWork, kind: "Libro" } : publicWork;
    const [works, front, genres, places] = await Promise.all([
      db.work.findMany({
        where,
        omit: { content: true, articleHtml: true, sampleText: true },
        include: {
          edition: editionInfo,
          series: { select: { title: true } },
          author: { select: safeUser },
          _count: {
            select: {
              reactions: true,
              responses: { where: { approved: true } },
            },
          },
        },
        ...(paged
          ? {
              take: 12,
              skip: (page - 1) * 12,
              orderBy: [{ created: "desc" }, { id: "asc" }],
            }
          : {
              take: 1000,
              orderBy: [
                { featured: "desc" },
                { created: "desc" },
                { id: "asc" },
              ],
            }),
      }),
      currentFront(db),

      paged ? db.work.groupBy({ by: ["genre"], where, _count: true }) : [],
      paged
        ? db.user.groupBy({
            by: ["country", "city"],
            where: { works: { some: { ...where, penName: "" } } },
          })
        : [],
    ]);
    const ratings = await db.rating.groupBy({
      by: ["workId"],
      where: { workId: { in: works.map((w) => w.id) } },
      _avg: { stars: true },
      _count: true,
    });
    const map = new Map(ratings.map((x) => [x.workId, x]));
    s.set("Cache-Control", "public, max-age=0, s-maxage=60");
    s.json({
      ...(paged
        ? {
            pagination: {
              all,
              page,
              total: genres.reduce((sum, g) => sum + g._count, 0),
              genres: genres.map((x) => x.genre),
              countries: [...new Set(places.map((x) => x.country))],
              cities: [...new Set(places.map((x) => x.city))],
            },
          }
        : {}),
      front: front
        ? {
            ...front.settings,
            hero: works.some((w) => w.id === front.settings.hero)
              ? front.settings.hero
              : "",
          }
        : null,
      emailRecovery: mailReady(),
      google: googleReady(),
      tools: [env.ESCRIBIENDO_URL, env.LEE_URL].map((link) =>
        link && URL.canParse(link) && new URL(link).protocol === "https:"
          ? new URL(link).href
          : null,
      ),
      contact: /^\d{9,15}$/.test(env.WHATSAPP_NUMBER || "")
        ? env.WHATSAPP_NUMBER
        : null,
      works: works.map((w) => ({
        ...publicByline(w),
        average: map.get(w.id)?._avg.stars,
        count: map.get(w.id)?._count || 0,
      })),
    });
  };
}
