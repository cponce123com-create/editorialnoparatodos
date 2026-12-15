import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { JSDOM } from "jsdom";
import { analyze, renderPost, unpack } from "./medium-parser.js";
import { downloadMedium } from "./medium-routes.js";
import { cleanArticle } from "./article.js";
const doc = new JSDOM().window.document;
const html =
  strToU8(`<article><header><h1 class="p-name">Mi &amp; tu historia</h1></header><section class="p-summary">Bajada</section>
<section class="e-content"><div><h3>Mi &amp; tu historia</h3><p><b>Hola</b> <i>mundo</i><a href="javascript:alert()">prueba</a><a href="https://example.org">Enlace</a></p>
<figure><img src="../images/foto.png" alt="Lima" onerror="alert(1)"><figcaption>Plaza <small>Ana</small></figcaption></figure>
<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
<blockquote>Palabra</blockquote><ul><li>Uno</li></ul><script>alert()</script></div></section>
<footer><time class="dt-published" datetime="2024-01-02"></time><a class="p-canonical" href="https://medium.com/@ana/mi-historia-abcdef123456">Original</a></footer></article>`);
test("Medium conserva texto, enlaces, imágenes locales y créditos sin importar datos de cuenta", async () => {
  const out = await analyze(
    zipSync({
      "posts/uno.html": html,
      "posts/dos.html": html,
      "profile/info.html": html,
      "images/foto.png": new Uint8Array([1, 2]),
    }),
    doc,
  );
  assert.equal(out.posts.length, 1);
  assert.equal(out.errors.length, 1);
  const p = out.posts[0];
  assert.equal(p.title, "Mi & tu historia");
  assert.equal(p.summary, "Bajada");
  assert.equal(p.originalDate, "2024-01-02T00:00:00.000Z");
  assert.equal(p.images[0].file.length, 2);
  const article = cleanArticle(
    renderPost(p, ["https://res.cloudinary.com/demo/image/upload/uno.webp"]),
  );
  for (const fragment of [
    "<strong>Hola",
    "<em>mundo",
    "https://example.org",
    "Plaza<small>Ana",
    'alt="Lima"',
    "youtu.be/",
    "<blockquote>",
    "<li>Uno",
  ])
    assert(article.includes(fragment), article);
  assert.doesNotMatch(
    article,
    /onclick|onerror|<script|javascript:|iframe|Original|historia/,
  );
  assert.match(renderPost(p, []), /Imagen 1 pendiente/);
});
test("Rechaza rutas ajenas, entradas demasiado grandes y ZIP ilegibles", async () => {
  for (const data of [
    zipSync({ "../posts/x.html": html }),
    zipSync({ "posts/x.html": new Uint8Array(1000001) }),
    new Uint8Array(42),
  ])
    assert.throws(() => unpack(data));
  await assert.rejects(
    analyze(zipSync({ "profile/yo.html": html }), doc),
    /posts/,
  );
});
test("Solo descarga imágenes autorizadas, sin seguir redirecciones y con límites", async () => {
  let count = 0;
  const fetcher = async (url, opt) => {
    count++;
    assert.equal(opt.redirect, "error");
    return count === 1
      ? new Response("error", { status: 503 })
      : new Response("imagen", { headers: { "content-type": "image/jpeg" } });
  };
  for (const url of [
    "https://miro.medium.com.ejemplo.com/x",
    "http://miro.medium.com/a",
    "https://127.0.0.1/",
    "https://miro.medium.com:8080/a",
  ])
    await assert.rejects(downloadMedium(url, fetcher));
  assert.equal(count, 0);
  const url = "https://cdn-images-1.medium.com/x";
  assert.equal((await downloadMedium(url, fetcher)).toString(), "imagen");
  assert.equal(count, 2);
  await assert.rejects(
    downloadMedium(
      url,
      async () =>
        new Response(new Uint8Array(5000001), {
          headers: { "content-type": "image/png" },
        }),
    ),
    /5 MB/,
  );
  await assert.rejects(
    downloadMedium(url, async () => new Response("<html>")),
    /incompatible/,
  );
});
