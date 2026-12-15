import { Prisma } from "@prisma/client";

export async function frontIds(db, hero) {
  const latest = (kind) =>
    db.work.findMany({
      where: { state: "PUBLISHED", kind },
      select: { id: true },
      take: 12,
      orderBy: [{ featured: "desc" }, { created: "desc" }, { id: "asc" }],
    });
  const [books, posts] = await Promise.all([
    latest("Libro"),
    latest({ not: "Libro" }),
  ]);
  return [...books, ...posts].map((w) => w.id).concat(hero ? [hero] : []);
}

// El índice de firmas y las selecciones se calculan sobre todo el blog.
export async function blogPage(db, page) {
  const [index] = await db.$queryRaw`
 WITH posts AS (
 SELECT id,genre,created,featured,score,
 row_number() OVER(PARTITION BY CASE WHEN "penName"<>'' THEN "signatureId" ELSE "authorId" END ORDER BY featured DESC,created DESC,id) AS position
 FROM "Work" WHERE state='PUBLISHED' AND kind<>'Libro'
 )
 SELECT (SELECT coalesce(json_agg(s),'[]'::json) FROM (
 SELECT DISTINCT ON(w."seriesId") w."seriesId",w.cover,w."coverAlt",w.title,
 s.title AS "seriesTitle",coalesce(e."authorName",u.name) AS "authorName",
 count(*) OVER(PARTITION BY w."seriesId")::int AS episodes
 FROM "Work" w JOIN "Series" s ON w."seriesId"=s.id JOIN "User" u ON u.id=w."authorId"
 LEFT JOIN "Edition" e ON e."workId"=w.id
 WHERE w.state='PUBLISHED' AND w."penName"=''
 ORDER BY w."seriesId",w.created,w.id) s) AS series,
 count(*)::int AS total,array_agg(DISTINCT genre ORDER BY genre) AS genres,
 ARRAY(SELECT id FROM posts ORDER BY created DESC,id LIMIT 12 OFFSET ${(page - 1) * 12}) AS ids,
 ARRAY(SELECT id FROM posts ORDER BY featured DESC,coalesce(score,0) DESC,created DESC,id LIMIT 3) AS picks,
 ARRAY(SELECT id FROM posts WHERE position=1 ORDER BY featured DESC,created DESC,id LIMIT 6) AS voices
 FROM posts`;
  return { ...index, genres: index.genres ?? [] };
}

export async function filterPosts(db, input, check) {
  const {
    stream,
    q = "",
    topic = "",
    page = 1,
    follow = [],
    fav = [],
    topics = [],
    pending = [],
    read = [],
  } = input;
  check(
    ["Recientes", "Populares", "Para ti", "Guardados", "Siguiendo"].includes(
      stream,
    ) &&
      Number.isSafeInteger(page) &&
      page >= 1 &&
      page <= 100000,
  );
  check(
    [q, topic].every(
      (x) => typeof x === "string" && x.length <= 200 && !x.includes("\0"),
    ),
  );
  for (const list of [follow, fav, topics, pending, read])
    check(
      Array.isArray(list) &&
        list.length <= 2000 &&
        list.every(
          (x) => typeof x === "string" && x.length <= 150 && !x.includes("\0"),
        ),
    );
  const filters = [Prisma.sql`kind<>'Libro'`];
  if (topic) filters.push(Prisma.sql`genre=${topic}`);
  if (q)
    filters.push(
      Prisma.sql`strpos(lower(concat_ws(' ',title,summary,author,kind,genre)),lower(${q}))>0`,
    );
  if (stream === "Guardados") filters.push(Prisma.sql`id=ANY(${fav}::text[])`);
  if (stream === "Siguiendo")
    filters.push(Prisma.sql`signature=ANY(${follow}::text[])`);
  const priority =
    stream === "Populares"
      ? Prisma.sql`(SELECT count(*) FROM "Reaction" r WHERE r."workId"=p.id)`
      : stream === "Para ti"
        ? Prisma.sql`
 coalesce(score,0)/6+featured::int+
 16*(id=ANY(${pending}::text[]))::int+12*(signature=ANY(${follow}::text[]))::int+10*(genre=ANY(${topics}::text[]))::int+
 4*least(2,(SELECT count(*) FROM history h WHERE h.signature=p.signature))+
 least(7,3*(SELECT count(*) FROM history h WHERE h.genre=p.genre))+
 5*(EXISTS(SELECT FROM history h WHERE h.tags && p.tags))::int`
        : Prisma.sql`0`;
  const [result] = await db.$queryRaw`
 WITH visible AS (
 SELECT w.id,w.kind,w.genre,w.featured,w.score,w.created,w.tags,w.title,w.summary,
 CASE WHEN w."penName"<>'' THEN w."signatureId" ELSE w."authorId" END signature,
 coalesce(nullif(w."penName",''),e."authorName",u.name) author
 FROM "Work" w JOIN "User" u ON u.id=w."authorId" LEFT JOIN "Edition" e ON e."workId"=w.id
 WHERE w.state='PUBLISHED'
 ), history AS (SELECT signature,genre,tags FROM visible WHERE id=ANY(${read}::text[])),
 hits AS (SELECT id,created,featured,${priority} AS priority FROM visible p WHERE ${Prisma.join(filters, " AND ")})
 SELECT count(*)::int AS total,ARRAY(SELECT id FROM hits ORDER BY priority DESC,${stream === "Recientes" ? Prisma.empty : Prisma.sql`featured DESC,`}created DESC,id LIMIT 10 OFFSET ${(page - 1) * 10}) ids FROM hits`;
  return result;
}
