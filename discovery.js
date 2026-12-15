import { Prisma } from "@prisma/client";

const sortOrders = new Map([
  ["relevance", Prisma.sql`priority DESC, featured DESC, created DESC`],
  ["recent", Prisma.sql`created DESC`],
  ["short", Prisma.sql`minutes ASC, created DESC`],
  ["title", Prisma.sql`npt_fold(title) ASC`],
  ["price", Prisma.sql`cents ASC, created DESC`],
]);

export async function discover(db, input, check) {
  const {
    q = "",
    mode = "",
    duration = "",
    genre = "",
    country = "",
    city = "",
    mood = "",
    books = true,
    sort = "relevance",
    page = 1,
    random = false,
    known = [],
    seen = [],
  } = input;
  check(
    typeof books === "boolean" &&
      typeof random === "boolean" &&
      sortOrders.has(sort),
  );
  check(Number.isSafeInteger(page) && page > 0 && page <= 100000);
  check(
    ["", "free", "new", "unknown", "book", "mag"].includes(mode) &&
      ["", "5", "15", "16"].includes(duration),
  );
  check(
    [q, genre, country, city, mood].every(
      (x) => typeof x === "string" && x.length <= 120 && !x.includes("\0"),
    ) && q.length <= 100,
  );
  for (const ids of [known, seen])
    check(
      Array.isArray(ids) &&
        ids.length <= 2000 &&
        ids.every(
          (id) =>
            typeof id === "string" && id.length <= 120 && !id.includes("\0"),
        ),
    );
  const query = q.trim().normalize("NFC");
  const where = [Prisma.sql`w.state='PUBLISHED'`];
  if (books || mode === "book") where.push(Prisma.sql`w.kind='Libro'`);
  if (mode === "mag") where.push(Prisma.sql`w.kind<>'Libro'`);
  const filters = [];
  if (genre) filters.push(Prisma.sql`genre=${genre}`);
  if (city) filters.push(Prisma.sql`city=${city}`);
  if (country) filters.push(Prisma.sql`country=${country}`);
  if (mood)
    filters.push(Prisma.sql`coalesce(nullif(mood,''),CASE npt_fold(genre)
 WHEN 'opinion' THEN 'Reflexionar' WHEN 'panfleto' THEN 'Debatir'
 WHEN 'poesia' THEN 'Inspirarme' WHEN 'suspenso' THEN 'Intriga'
 WHEN 'humor' THEN 'Reír' WHEN 'novela' THEN 'Emocionarme' WHEN 'cuentos' THEN 'Emocionarme' END)=${mood}`);
  if (mode === "free") filters.push(Prisma.sql`cents=0`);
  if (mode === "new") filters.push(Prisma.sql`publications<=2`);
  if (mode === "unknown") {
    if (known.length)
      filters.push(Prisma.sql`signature <> ALL(${known}::text[])`);
    if (seen.length)
      filters.push(
        Prisma.sql`signature NOT IN (SELECT signature FROM visible WHERE id=ANY(${seen}::text[]))`,
      );
  }
  if (duration === "5") filters.push(Prisma.sql`minutes<=5`);
  if (duration === "15") filters.push(Prisma.sql`minutes BETWEEN 6 AND 15`);
  if (duration === "16") filters.push(Prisma.sql`minutes>15`);
  const full = query.length >= 3;
  const order = random ? Prisma.sql`random()` : sortOrders.get(sort);
  const [result] = await db.$queryRaw`
 WITH visible AS (
  SELECT w.id,w.title,w.genre,w.kind,w.cover,w."coverAlt",w.minutes,w.cents,w.created,w.featured,w.mood,
    CASE WHEN pen THEN w."signatureId" ELSE w."authorId" END signature,
    CASE WHEN pen THEN w."penName" ELSE coalesce(e."authorName",u.name) END author,
    CASE WHEN pen THEN '' ELSE u.city END city, CASE WHEN pen THEN '' ELSE u.country END country,
    ${query ? Prisma.sql`concat_ws(' ',w.summary,array_to_string(w.tags,' '),CASE WHEN NOT pen THEN s.title END)` : Prisma.sql`''`} extra
  FROM "Work" w JOIN "User" u ON u.id=w."authorId"
  LEFT JOIN "Edition" e ON e."workId"=w.id LEFT JOIN "Series" s ON s.id=w."seriesId"
  CROSS JOIN LATERAL (SELECT w."penName"<>'' AND w."signatureId"<>'' AS pen) flags
  WHERE ${Prisma.join(where, " AND ")}
 ), candidates AS (
  SELECT *, ${mode === "new" ? Prisma.sql`count(*) OVER(PARTITION BY signature)` : Prisma.sql`0`} publications FROM visible
 ), filtered AS (
  SELECT *,${query ? Prisma.sql`npt_fold(concat_ws(' ',title,genre,kind,author,extra))` : Prisma.sql`''`} haystack
  FROM candidates ${filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, " AND ")}` : Prisma.empty}
 ), hits AS (
  SELECT id FROM "Work" WHERE state='PUBLISHED' AND cents=0 AND ${full ? Prisma.sql`to_tsvector('spanish',content) @@ plainto_tsquery('spanish',${query})` : Prisma.sql`false`}
 ), ranked AS MATERIALIZED (
 SELECT f.*,h.id IS NOT NULL AS matched,
 ${
   query
     ? Prisma.sql`CASE
 WHEN strpos(npt_fold(title),npt_fold(${query}))>0 THEN 4
 WHEN NOT EXISTS (SELECT FROM unnest(${query.split(/\s+/)}::text[]) term WHERE strpos(haystack,npt_fold(term))=0) THEN 3
 WHEN h.id IS NOT NULL THEN 2
 WHEN NOT EXISTS (SELECT FROM unnest(${query.split(/\s+/)}::text[]) term WHERE strpos(haystack,npt_fold(term))=0
   AND (length(term)<4 OR NOT EXISTS (SELECT FROM regexp_split_to_table(haystack,'[^a-z0-9]+') token
     WHERE abs(length(term)-length(token))<=1 AND npt_close(npt_fold(term),token)))) THEN 1
 ELSE 0 END`
     : Prisma.sql`3`
 } AS priority
 FROM filtered f LEFT JOIN hits h ON h.id=f.id
 ), selected AS (
 SELECT * FROM ranked WHERE priority>0 ORDER BY ${order},id LIMIT ${random ? 1 : 12} OFFSET ${random ? 0 : (page - 1) * 12}
 )
 SELECT (SELECT count(*)::int FROM ranked WHERE priority>0) AS total,
 ARRAY(SELECT json_build_object('id',id,'title',title,'genre',genre,'kind',kind,'cover',cover,'coverAlt',"coverAlt",'minutes',minutes,'cents',cents,
 'author',json_build_object('name',author),'near',priority=1,
 'snippet',CASE WHEN matched THEN (SELECT ts_headline('spanish',content,plainto_tsquery('spanish',${query}), 'MaxWords=26, MinWords=8, StartSel=«, StopSel=»') FROM "Work" w WHERE w.id=selected.id AND w.state='PUBLISHED' AND w.cents=0) END)
 FROM selected) AS works`;
  return result;
}
