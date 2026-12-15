BEGIN;
CREATE TABLE "Signature" (
  "id" TEXT PRIMARY KEY DEFAULT ('firma-' || replace(gen_random_uuid()::text, '-', '')),
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "penName" TEXT NOT NULL
);
CREATE UNIQUE INDEX "Signature_authorId_penName_key" ON "Signature"("authorId","penName");

CREATE TEMP TABLE old_signatures ON COMMIT DROP AS
SELECT "authorId", "penName" AS pen, "signatureId" AS old_id FROM "Work" WHERE "penName" <> ''
UNION
SELECT w."authorId", r.snapshot->>'penName', r.snapshot->>'signatureId'
FROM "Revision" r JOIN "Work" w ON w.id=r."workId" WHERE r.snapshot->>'penName' <> ''
UNION
SELECT w."authorId", p.snapshot->>'penName', p.snapshot->>'signatureId'
FROM "Preview" p JOIN "Work" w ON w.id=p."workId" WHERE p.snapshot->>'penName' <> '';

INSERT INTO "Signature" ("authorId","penName") SELECT DISTINCT "authorId",pen FROM old_signatures;
CREATE TEMP TABLE mapping ON COMMIT DROP AS
SELECT o.old_id, s.id FROM old_signatures o JOIN "Signature" s
ON s."authorId"=o."authorId" AND s."penName"=o.pen WHERE o.old_id LIKE 'firma-%';
UPDATE "ReaderItem" SET target=m.id FROM mapping m WHERE kind='follow' AND target=m.old_id;
UPDATE "Audience" SET "authorId"=m.id FROM mapping m WHERE "authorId"=m.old_id;
UPDATE "Work" w SET "signatureId"=s.id, "seriesId"=NULL FROM "Signature" s
WHERE w."authorId"=s."authorId" AND w."penName"=s."penName";
UPDATE "Revision" r SET snapshot=r.snapshot || jsonb_build_object('signatureId',s.id,'seriesId',NULL)
FROM "Work" w JOIN "Signature" s ON w."authorId"=s."authorId"
WHERE r."workId"=w.id AND r.snapshot->>'penName'=s."penName";
UPDATE "Preview" p SET snapshot=p.snapshot || jsonb_build_object('signatureId',s.id,'seriesId',NULL)
FROM "Work" w JOIN "Signature" s ON w."authorId"=s."authorId"
WHERE p."workId"=w.id AND p.snapshot->>'penName'=s."penName";
COMMIT;
