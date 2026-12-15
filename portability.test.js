import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { strToU8, zipSync } from "fflate";
import { importFile } from "./portability.js";
import { wordArticle } from "./word.js";
const doc = new JSDOM().window.document;
test("WordPress WXR conserva categorías, fecha, enlaces e imagen destacada sin importar páginas ni adjuntos como artículos", async () => {
  const data =
    strToU8(`<rss xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"><channel><link>https://example.org/</link>
 <item><wp:post_type>attachment</wp:post_type><wp:post_id>42</wp:post_id><wp:attachment_url>https://ana.files.wordpress.com/uno.jpg</wp:attachment_url></item>
 <item><wp:post_type>page</wp:post_type><title>Política</title></item>
 <item><wp:post_type>post</wp:post_type><wp:post_id>3</wp:post_id><wp:status>publish</wp:status>
 <title>La mar</title><link>https://example.org/la-mar</link><wp:post_date_gmt>2025-05-01 11:22:33</wp:post_date_gmt>
 <excerpt:encoded><![CDATA[<p>Sobre el mar</p>]]></excerpt:encoded><content:encoded><![CDATA[<!-- wp:paragraph --><p>Texto <em>cursivo</em></p>]]></content:encoded><category>Arte</category>
 <wp:postmeta><wp:meta_key>_thumbnail_id</wp:meta_key><wp:meta_value>42</wp:meta_value></wp:postmeta></item></channel></rss>`);
  const { posts } = await importFile(data, "mi-blog.xml", doc);
  assert.equal(posts.length, 1);
  const [p] = posts;
  assert.equal(p.title, "La mar");
  assert.deepEqual(p.labels, ["Arte"]);
  assert.match(p.images[p.coverIndex].src, /uno.jpg/);
  assert.equal(p.originalDate, "2025-05-01T11:22:33.000Z");
  assert.equal(p.summary, "Sobre el mar");
  assert.match(p.markup, /<em>cursivo/);
  await assert.rejects(
    importFile(strToU8("<!DOCTYPE rss><rss/>"), "sitio.wxr", doc),
  );
});
test("Substack enlaza HTML con CSV, comillas, comas e imágenes locales sin cargar suscriptores", async () => {
  const zip = zipSync({
    "sitio/posts.csv": strToU8(
      'post_id,title,subtitle,post_date,is_published\r\n123.la-mar,"Mi mar, mi casa","La ""voz""",2024-05-10,true',
    ),
    "sitio/posts/123.la-mar.html": strToU8(
      '<p>Relato</p><img src="../images/1.jpg">',
    ),
    "sitio/images/1.jpg": new Uint8Array([1, 2]),
    "subscribers.csv": strToU8("privado"),
  });
  const result = await importFile(zip, "substack.zip", doc);
  assert.equal(result.platform, "Substack");
  const [p] = result.posts;
  assert.equal(p.title, "Mi mar, mi casa");
  assert.equal(p.summary, 'La "voz"');
  assert.equal(p.images[0].file.length, 2);
  assert.equal(p.draft, false);
  assert.doesNotMatch(JSON.stringify(result), /privado/);
});
test("Markdown conserva bloques y descarta código activo y enlaces peligrosos", async () => {
  const {
    posts: [p],
  } = await importFile(
    strToU8(
      "# Lima\n\n**Texto**\n\n> Nota\n\n![vista](foto.jpg)\n\n<script>alert(1)</script>\n\n[prueba](javascript:alert)",
    ),
    "libro.md",
    doc,
  );
  assert.equal(p.title, "Lima");
  assert.match(p.markup, /<strong>Texto/);
  assert.match(p.markup, /blockquote/);
  assert.doesNotMatch(p.markup, /script|alert/);
  assert.equal(p.images[0].alt, "vista");
});
test("DOCX conserva texto y negritas desde un documento Word empaquetado", async () => {
  const zip = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>La plaza</w:t></w:r></w:p></w:body></w:document>',
    ),
  });
  const result = await importFile(zip, "Opinión.docx", doc, wordArticle);
  assert.equal(result.posts[0].title, "Opinión");
  assert.match(result.posts[0].markup, /<strong>La plaza/);
  await assert.rejects(
    importFile(
      zipSync({ "other.xml": strToU8("x") }),
      "mal.docx",
      doc,
      wordArticle,
    ),
  );
});
