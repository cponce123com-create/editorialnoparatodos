import { discover } from "./discovery.js";
import { Prisma } from "@prisma/client";
export const peruDay = (offset = 0) =>
  new Date(Date.now() - 18000000 - offset * 86400000)
    .toISOString()
    .slice(0, 10);
export const preorder = (w) =>
  Boolean(w.cents && w.launch && new Date(w.launch) > new Date());
export async function campaignFor(db, workId, id) {
  if (typeof id !== "string" || !/^c[a-z0-9]{15,40}$/.test(id)) return null;
  return (
    (
      await db.campaign.findFirst({
        where: { id, workId },
        select: { id: true },
      })
    )?.id || null
  );
}
export function reach({ app, db, editorial, limit, check, field, digest }) {
  const scope = (u) => (u.role === "SUPERADMIN" ? {} : { authorId: u.id });
  const managed = async (r) => {
    const work = await db.work.findFirst({
      where: { id: r.params.id, state: "PUBLISHED", ...scope(r.user) },
      select: { id: true, cents: true },
    });
    check(work, 404, "Obra no disponible");
    return work;
  };
  app.post("/api/discover", limit(180), async (r, s) =>
    s.json(await discover(db, r.body || {}, check)),
  );
  app.get("/api/search", limit(240), async (r, s) => {
    const query = field(r.query.q, 100);
    const result = await db.$queryRaw`
 SELECT "id",ts_headline('spanish',"content",plainto_tsquery('spanish',${query}), 'MaxWords=26, MinWords=8, StartSel=«, StopSel=»') AS snippet
 FROM "Work" WHERE "state"='PUBLISHED' AND "cents"=0 AND to_tsvector('spanish',"content") @@ plainto_tsquery('spanish',${query})
 ORDER BY ts_rank(to_tsvector('spanish',"content"),plainto_tsquery('spanish',${query})) DESC,"id" LIMIT 80`;
    s.json(result);
  });
  app.post("/api/promotion/:id", editorial, limit(60), async (r, s) => {
    const w = await managed(r),
      { mood, tags, launch } = r.body;
    check(
      [
        "",
        "Reflexionar",
        "Debatir",
        "Reír",
        "Emocionarme",
        "Intriga",
        "Inspirarme",
      ].includes(mood),
    );
    check(Array.isArray(tags) && tags.length <= 12);
    const date = launch ? new Date(launch) : null;
    check(
      !date || (w.cents && Number.isFinite(+date)),
      400,
      "La preventa solo está disponible en libros de pago.",
    );
    const change = await db.work.updateMany({
      where: { id: w.id, state: "PUBLISHED", ...scope(r.user) },
      data: {
        mood,
        launch: date,
        tags: [...new Set(tags.map((x) => field(x, 45)))],
      },
    });
    check(change.count, 409);
    s.json({ ok: true });
  });
  app.post("/api/campaign/:id", editorial, limit(40), async (r, s) => {
    const { id: workId } = await managed(r);
    const label = field(r.body.label, 70);
    const row = await db.campaign.upsert({
      where: { workId_label: { workId, label } },
      update: {},
      create: { workId, label },
    });
    s.json(row);
  });
  let purged = "";
  app.post("/api/activity/:id", limit(220), async (r, s) => {
    const workId = r.params.id,
      { session, reading, progress, seconds, source, share } = r.body;
    check(
      r.cookies.visitor &&
        typeof session === "string" &&
        /^[a-z0-9-]{24,50}$/i.test(session),
    );
    check(
      typeof reading === "boolean" &&
        Number.isInteger(progress) &&
        progress >= 0 &&
        progress <= 100 &&
        Number.isInteger(seconds) &&
        seconds >= 0 &&
        seconds <= 14400,
    );
    const w = await db.work.findFirst({
      where: { id: workId, state: "PUBLISHED" },
      select: { authorId: true },
    });
    check(w, 404);
    const day = peruDay(),
      visit = digest(day + session + r.cookies.visitor),
      visitor = digest(w.authorId + ":" + r.cookies.visitor);
    const channel = [
      "WhatsApp",
      "Facebook",
      "Instagram",
      "Buscador",
      "Otra web",
      "Editorial",
    ].includes(source)
      ? source
      : "Directo";
    const campaign = await campaignFor(db, workId, r.body.campaign);
    await db.$executeRaw`INSERT INTO "Activity" ("workId",visit,visitor,day,source,campaign,progress,seconds,reading,shares)
 VALUES(${workId},${visit},${visitor},${day},${channel},${campaign},${reading ? progress : 0},${reading ? seconds : 0},${reading},${share === true ? 1 : 0})
 ON CONFLICT ("workId",visit) DO UPDATE SET
 progress=GREATEST("Activity".progress,EXCLUDED.progress),
 seconds=GREATEST("Activity".seconds,EXCLUDED.seconds),
 reading="Activity".reading OR EXCLUDED.reading,
 shares="Activity".shares+EXCLUDED.shares`;
    if (purged !== day) {
      await db.activity.deleteMany({ where: { day: { lt: peruDay(89) } } });
      purged = day;
    }
    s.json({ ok: true });
  });
  app.get("/api/insights", editorial, limit(100), async (r, s) => {
    const days = Number(r.query.days || 30);
    check([7, 30, 90].includes(days));
    const start = peruDay(days - 1);
    const from = new Date(start + "T05:00:00Z");
    const filter = {
      ...scope(r.user),
      ...(r.query.work ? { id: field(r.query.work) } : {}),
    };
    const works = await db.work.findMany({
      where: filter,
      select: {
        id: true,
        title: true,
        authorId: true,
        signatureId: true,
        cents: true,
        seriesId: true,
        season: true,
        episode: true,
        series: { select: { title: true } },
      },
    });
    if (r.query.work) check(works.length, 404);
    const ids = works.map((w) => w.id);
    const authors = [...new Set(works.map((w) => w.signatureId || w.authorId))];
    if (!ids.length)
      return s.json({
        works: [],
        daily: [],
        campaigns: [],
        sources: [],
        quotes: [],
        followers: 0,
        audience: [],
        unique: 0,
      });
    const idList = Prisma.join(ids);
    const [
      activities,
      orders,
      metrics,
      campaigns,
      followers,
      audience,
      quotes,
      distinct,
      sources,
      traffic,
    ] = await Promise.all([
      db.$queryRaw`SELECT "workId", day, count(*)::int visits,count(*) FILTER(WHERE reading)::int reads,
 count(*) FILTER(WHERE reading AND progress>=95 AND seconds>=5)::int completed,
 sum(seconds)::int seconds,sum(shares)::int shares,
 count(*) FILTER(WHERE reading AND progress<25)::int first,
 count(*) FILTER(WHERE reading AND progress>=25 AND progress<50)::int AS "second",
 count(*) FILTER(WHERE reading AND progress>=50 AND progress<75)::int third,
 count(*) FILTER(WHERE reading AND progress>=75)::int fourth
 FROM "Activity" WHERE day>=${start} AND "workId" IN (${idList}) GROUP BY "workId", day`,
      db.$queryRaw`SELECT "workId",campaign,to_char(created - interval '5 hours','YYYY-MM-DD') AS day, count(*)::int clicks,
 count(*) FILTER(WHERE status IN ('Pagado','Entregado'))::int sales,
 coalesce(sum(cents) FILTER(WHERE status IN ('Pagado','Entregado')),0)::int revenue,
 count(*) FILTER(WHERE preorder)::int reservations FROM "Order" WHERE created>=${from} AND "workId" IN (${idList}) GROUP BY 1,2,3`,
      db.metric.findMany({
        where: { workId: { in: ids }, day: { gte: start } },
        select: { workId: true, day: true, downloads: true },
      }),
      db.campaign.findMany({
        where: { workId: { in: ids } },
        orderBy: { created: "desc" },
      }),
      db.readerItem.count({
        where: { kind: "follow", target: { in: authors } },
      }),
      db.audience.groupBy({
        by: ["day"],
        where: { authorId: { in: authors }, day: { gte: start } },
        _sum: { gained: true, lost: true },
      }),
      db.$queryRaw`SELECT target, value, count(DISTINCT "userId")::int total FROM "ReaderItem" r JOIN "Work" w ON w.id=r.target
 WHERE r.kind='notes' AND r.updated>=${from} AND r.target IN (${idList}) AND w.state='PUBLISHED' AND position(r.value IN w.content)>0
 GROUP BY 1,2 HAVING count(DISTINCT "userId")>=3 ORDER BY total DESC LIMIT 10`,
      db.$queryRaw`SELECT count(DISTINCT visitor)::int total FROM "Activity" WHERE reading AND day>=${start} AND "workId" IN (${idList})`,
      db.activity.groupBy({
        by: ["source"],
        where: { day: { gte: start }, workId: { in: ids } },
        _count: true,
      }),
      db.activity.groupBy({
        by: ["campaign"],
        where: {
          day: { gte: start },
          workId: { in: ids },
          campaign: { not: null },
        },
        _count: true,
      }),
    ]);
    const byId = new Map(works.map((w) => [w.id, w]));
    const daily = Array.from({ length: days }, (_, i) => ({
      day: peruDay(days - 1 - i),
    }));
    const byDay = new Map(daily.map((x) => [x.day, x]));
    const byCampaign = new Map(campaigns.map((c) => [c.id, c]));
    for (const x of traffic) {
      const c = byCampaign.get(x.campaign);
      if (c) c.visits = x._count;
    }
    for (const { day, workId, campaign, ...values } of [
      ...activities,
      ...orders,
      ...metrics,
    ]) {
      for (const target of [
        byId.get(workId),
        byDay.get(day),
        byCampaign.get(campaign),
      ].filter(Boolean))
        for (const [k, v] of Object.entries(values))
          target[k] = (target[k] || 0) + v;
    }
    for (const x of audience) Object.assign(byDay.get(x.day) || {}, x._sum);
    s.json({
      works,
      daily,
      campaigns,
      sources,
      quotes,
      followers,
      unique: distinct[0].total,
    });
  });
}
