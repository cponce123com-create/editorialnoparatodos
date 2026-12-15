import { build, transform } from "esbuild";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
const directory = "public/assets";
await mkdir(directory, { recursive: true });
const digest = (buffer) =>
  createHash("sha256").update(buffer).digest("hex").slice(0, 16);
const manifest = { version: 1, aliases: {}, files: [], clientParts: [] };
async function asset(name, extension, data) {
  const buffer = Buffer.from(data),
    path = "/assets/" + name + "." + digest(buffer) + "." + extension;
  await writeFile("public" + path, buffer);
  manifest.files.push(path);
  return path;
}
const template = await readFile("template.html", "utf8");
const scripts = [
  ...template.matchAll(/<script src="(\/[^"]+)"><\/script>/g),
].map((m) => m[1]);
manifest.clientParts = scripts.filter((p) => p !== "/boot.js");
const source = (
  await Promise.all(
    manifest.clientParts.map((p) => readFile("public" + p, "utf8")),
  )
).join("\n;\n");
manifest.client = await asset(
  "client",
  "js",
  (
    await transform(source, {
      loader: "js",
      minifyWhitespace: true,
      minifySyntax: true,
      minifyIdentifiers: false,
      target: "es2024",
    })
  ).code,
);
manifest.boot = await asset(
  "boot",
  "js",
  (await transform(await readFile("public/boot.js", "utf8"), { minify: true }))
    .code,
);
manifest.css = await asset(
  "styles",
  "css",
  (
    await transform(await readFile("public/extra.css", "utf8"), {
      loader: "css",
      minify: true,
    })
  ).code,
);
for (const entry of [
  "composer.js",
  "social.js",
  "studio.js",
  "word.js",
  "medium.js",
  "export-library.js",
]) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: "esm",
    write: false,
  });
  const path = await asset(
    entry.slice(0, -3),
    entry === "word.js" ? "mjs" : "js",
    result.outputFiles[0].contents,
  );
  manifest.aliases[entry === "word.js" ? "/vendor/word.mjs" : "/" + entry] =
    path;
}
for (const name of ["offline.js", "events.js", "delivery.js"]) {
  manifest.aliases["/" + name] = await asset(
    name.slice(0, -3),
    "js",
    (
      await transform(await readFile("public/" + name, "utf8"), {
        minifyWhitespace: true,
        minifySyntax: true,
        minifyIdentifiers: false,
      })
    ).code,
  );
}
manifest.aliases["/offline.css"] = await asset(
  "offline",
  "css",
  (
    await transform(await readFile("public/offline.css", "utf8"), {
      loader: "css",
      minify: true,
    })
  ).code,
);
manifest.aliases["/import.mjs"] = await asset(
  "import",
  "mjs",
  (
    await transform(await readFile("public/import.mjs", "utf8"), {
      minifyWhitespace: true,
      minifySyntax: true,
    })
  ).code,
);
for (const name of await readdir("public")) {
  if (/\.(?:webp|jpg|png|svg|avif)$/i.test(name)) {
    const dot = name.lastIndexOf(".");
    manifest.aliases["/" + name] = await asset(
      name.slice(0, dot),
      name.slice(dot + 1),
      await readFile("public/" + name),
    );
  }
}
for (let i = 0; i < 4; i++)
  manifest.aliases["/revista" + i + ".jpg"] =
    manifest.aliases["/revista" + i + ".webp"];
manifest.aliases["/lora.woff2"] = await asset(
  "lora",
  "woff2",
  await readFile(
    "node_modules/@fontsource/lora/files/lora-latin-400-normal.woff2",
  ),
);
for (const size of [192, 512])
  manifest.aliases["/app-" + size + ".png"] = await asset(
    "icon-" + size,
    "png",
    await sharp("public/cuervo.webp")
      .resize(size * 0.75, size * 0.75)
      .extend({
        top: size / 8,
        bottom: size / 8,
        left: size / 8,
        right: size / 8,
        background: "#fbf9f3",
      })
      .flatten({ background: "#fbf9f3" })
      .png()
      .toBuffer(),
  );
for (const [name, path] of Object.entries({
  "zip.mjs": "fflate/esm/browser.js",
  "pdf.mjs": "pdfjs-dist/build/pdf.min.mjs",
  "pdf.worker.mjs": "pdfjs-dist/build/pdf.worker.min.mjs",
})) {
  manifest.aliases["/vendor/" + name] = await asset(
    name.replace(".mjs", ""),
    "mjs",
    await readFile("node_modules/" + path),
  );
}
const offlineVersion = digest(
  JSON.stringify([
    manifest.aliases["/offline.js"],
    manifest.aliases["/events.js"],
    manifest.aliases["/offline.css"],
    manifest.aliases["/cuervo.webp"],
  ]),
);
manifest.worker = await asset(
  "worker",
  "js",
  (await readFile("public/sw.js", "utf8")).replace(
    /const version = "[^"]+";/,
    'const version = "npt-offline-' + offlineVersion + '";',
  ),
);
manifest.files.sort();
manifest.build = digest(JSON.stringify(manifest));
await writeFile(
  directory + "/manifest.json",
  JSON.stringify(manifest, null, 2),
);
console.log("Recursos compilados", manifest.build, manifest.files.length);
