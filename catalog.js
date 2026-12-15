import { blogPage, frontIds, filterPosts } from "./catalog-feed.js";
import { Prisma } from "@prisma/client";
import { currentFront } from "./management.js";
import { publicAuthorWhere, publicByline } from "./blog.js";
import { mailReady } from "./operations.js";
import { googleReady } from "./google.js";
async function profilePage(
  db,
  autor,
  page,
  { q = "", kind = "all", sort = "editorial" },
  check,
) {
  const orders = new Map([
    ["editorial", Prisma.sql`featured DESC,created DESC`],
    ["recent", Prisma.sql`created DESC`],
    ["short", Prisma.sql`minutes ASC`],
    ["title", Prisma.sql`npt_fold(title) ASC`],
  ]);
  check(
    typeof q === "string" &&
      q.length <= 150 &&
      !q.includes("\0") &&
      ["all", "books", "posts"].includes(kind) &&
      orders.has(sort),
    400,
    "Filtro no válido",
  );
  const by = publicAuthorWhere(autor);
  const [data] = await db.$queryRaw`
 WITH profile AS (
 SELECT id,kind,featured,created,minutes,title,
 ${q ? Prisma.sql`strpos(npt_fold(concat_ws(' ', title,summary,genre,array_to_string(tags,' '))),npt_fold(${q}))>0` : Prisma.sql`true`} AS matches
 FROM "Work" WHERE state='PUBLISHED' AND ${by.signatureId ? Prisma.sql`"signatureId"=${autor} AND "penName"<>''` : Prisma.sql`"authorId"=${autor} AND "penName"=''`}
 ), hits AS (SELECT * FROM profile WHERE matches ${kind === "all" ? Prisma.empty : kind === "books" ? Prisma.sql`AND kind='Libro'` : Prisma.sql`AND kind<>'Libro'`})
 SELECT count(*)::int AS total,count(*) FILTER(WHERE kind='Libro')::int AS books,
 (SELECT count(*)::int FROM hits) AS found,
 ARRAY(SELECT id FROM hits ORDER BY ${orders.get(sort)},id ASC LIMIT 12 OFFSET ${(page - 1) * 12}) AS ids FROM profile`;
  return data;
}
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
    const home = r.query.ambito === "inicio";
    const blog = r.query.ambito === "blog";
    const filtered = r.method === "POST";
    const { obra, autor, serie } = r.query;
    for (const ref of [obra, autor, serie])
      if (ref !== undefined)
        check(
          typeof ref === "string" && ref.length > 0 && ref.length <= 200,
          400,
          "Referencia no válida",
        );
    check(
      !serie || Object.keys(r.query).length === 1,
      400,
      "Consulta no válida",
    );
    check(!(obra && autor) && !(obra && paged), 400, "Consulta no válida");
    check(
      !(blog || home || filtered) ||
        (!obra &&
          !autor &&
          (!blog || paged) &&
          (!home || !paged) &&
          (!filtered || Object.keys(r.query).length === 0)),
      400,
      "Consulta no válida",
    );
    const orderBy = [{ featured: "desc" }, { created: "desc" }, { id: "asc" }];
    let where = autor
      ? { ...publicWork, ...publicAuthorWhere(autor) }
      : paged && !all
        ? { ...publicWork, kind: "Libro" }
        : publicWork;
    if (serie) where = { ...publicWork, seriesId: serie, penName: "" };
    if (obra) {
      const target = await db.work.findFirst({
        where: { ...publicWork, id: obra },
        select: {
          genre: true,
          kind: true,
          seriesId: true,
          penName: true,
          authorId: true,
          signatureId: true,
          tags: true,
        },
      });
      where = { ...publicWork, id: obra };
      if (target) {
        const candidates = (criteria, take) =>
          db.work.findMany({
            where: { ...publicWork, id: { not: obra }, ...criteria },
            orderBy,
            take,
            select: { id: true },
          });
        const related = (
          await Promise.all([
            candidates(
              publicAuthorWhere(
                target.penName ? target.signatureId : target.authorId,
              ),
              3,
            ),
            candidates({ genre: target.genre }, 5),
            candidates(
              {
                OR: [
                  { kind: target.kind },
                  ...(target.tags.length
                    ? [{ tags: { hasSome: target.tags } }]
                    : []),
                ],
              },
              4,
            ),
          ])
        ).flat();
        where = {
          ...publicWork,
          OR: [
            { id: { in: [obra, ...related.map((x) => x.id)] } },
            ...(target.seriesId && !target.penName
              ? [{ seriesId: target.seriesId, penName: "" }]
              : []),
          ],
        };
      }
    }
    const profile = autor
      ? await profilePage(db, autor, page, r.query, check)
      : null;
    if (profile) where.id = { in: profile.ids };
    const cover = home ? await currentFront(db) : null;
    const feed = blog
      ? await blogPage(db, page)
      : filtered
        ? await filterPosts(db, r.body || {}, check)
        : null;
    if (home)
      where = {
        ...publicWork,
        id: { in: await frontIds(db, cover?.settings.hero) },
      };
    if (feed)
      where = {
        ...publicWork,
        kind: { not: "Libro" },
        id: {
          in: [...feed.ids, ...(feed.voices || []), ...(feed.picks || [])],
        },
      };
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
        ...(obra || autor || serie || feed || home
          ? { orderBy }
          : paged
            ? {
                take: 12,
                skip: (page - 1) * 12,
                orderBy: [{ created: "desc" }, { id: "asc" }],
              }
            : { take: 1000, orderBy }),
      }),
      home ? cover : filtered ? null : currentFront(db),

      paged && !autor && !feed
        ? db.work.groupBy({ by: ["genre"], where, _count: true })
        : [],
      paged && !autor && !feed
        ? db.user.groupBy({
            by: ["country", "city"],
            where: { works: { some: { ...where, penName: "" } } },
          })
        : [],
    ]);
    if (filtered)
      works.sort((a, b) => feed.ids.indexOf(a.id) - feed.ids.indexOf(b.id));
    if (profile)
      works.sort(
        (a, b) => profile.ids.indexOf(a.id) - profile.ids.indexOf(b.id),
      );
    const ratings = await db.rating.groupBy({
      by: ["workId"],
      where: { workId: { in: works.map((w) => w.id) } },
      _avg: { stars: true },
      _count: true,
    });
    const map = new Map(ratings.map((x) => [x.workId, x]));
    if (!filtered) s.set("Cache-Control", "public, max-age=0, s-maxage=60");
    s.json({
      ...(feed ? { feed } : {}),
      ...(paged && !feed
        ? {
            pagination: {
              all,
              page,
              ...(profile
                ? { books: profile.books, found: profile.found }
                : {}),
              total:
                profile?.total ?? genres.reduce((sum, g) => sum + g._count, 0),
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
