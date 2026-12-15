import { diffWords } from "diff";
export function compare(a, b, esc) {
  const parts = diffWords(a, b, { timeout: 300, maxEditLength: 2000 });
  return parts
    ? parts
        .map((p) =>
          p.added
            ? "<ins>" + esc(p.value) + "</ins>"
            : p.removed
              ? "<del>" + esc(p.value) + "</del>"
              : esc(p.value),
        )
        .join("")
    : esc(b);
}
export function extras(editor, f, { api, popup, esc }) {
  const tools = document.createElement("details");
  tools.className = "workbox";
  tools.innerHTML = `<summary>Herramientas de escritura</summary><div class="row">
 <button type="button">Modo enfoque</button><button type="button">Tabla</button><button type="button">+ Fila</button><button type="button">+ Columna</button><button type="button">Quitar tabla</button><button type="button">Nota al pie</button><button type="button">Referencia</button><button type="button">Ordenar bloques</button><button type="button">Revisión de calidad</button></div>
 <label>Importar texto de Word o TXT<input type="file" accept=".docx,.txt"></label>
 <label>Insertar galería · 2 a 6 fotos<input type="file" multiple accept="image/jpeg,image/png,image/webp"></label><small>La ortografía se revisa con el diccionario de tu navegador.</small>`;
  f.querySelector(".formatbar").before(tools);
  const [focus, table, row, col, remove, note, ref, sort, check] =
    tools.querySelectorAll("button");
  bindUIEvent(focus, "click", () => {
    focus.textContent = f.classList.toggle("focused")
      ? "Salir del enfoque"
      : "Modo enfoque";
  });
  bindUIEvent(table, "click", () =>
    editor
      .chain()
      .focus()
      .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
      .run(),
  );
  bindUIEvent(row, "click", () => editor.chain().focus().addRowAfter().run());
  bindUIEvent(col, "click", () =>
    editor.chain().focus().addColumnAfter().run(),
  );
  bindUIEvent(remove, "click", () =>
    editor.chain().focus().deleteTable().run(),
  );
  function append(type) {
    const value = prompt(type);
    if (!value?.trim()) return;
    let n = 1;
    editor.state.doc.forEach((node) => {
      const m = node.textContent.match(/^\[(\d{1,5})\] /);
      if (m) n = Math.max(n, Number(m[1]) + 1);
    });
    const chain = editor.chain().focus();
    if (type === "Nota al pie")
      chain.insertContent({ type: "text", text: "[" + n + "]" });
    chain
      .command(({ tr }) => {
        tr.insert(
          tr.doc.content.size,
          editor.schema.nodes.paragraph.create(
            null,
            editor.schema.text(
              (type === "Nota al pie" ? "[" + n + "] " : "Referencia · ") +
                value.trim(),
            ),
          ),
        );
        return true;
      })
      .run();
  }
  bindUIEvent(note, "click", () => append("Nota al pie"));
  bindUIEvent(ref, "click", () => append("Referencia"));
  bindUIEvent(sort, "click", () => {
    const blocks = editor.getJSON().content;
    popup(
      '<h2>Ordenar bloques</h2><small>Arrastra o utiliza las flechas.</small><ol class="sorter"></ol><button class="btn applyOrder">Aplicar orden</button>',
    );
    const list = document.querySelector(".sorter");
    let source;
    editor.state.doc.forEach((node, pos, index) => {
      const li = document.createElement("li");
      li.draggable = true;
      li.dataset.index = index;
      li.innerHTML =
        '<button aria-label="Subir">↑</button><button aria-label="Bajar">↓</button> ' +
        esc(
          (
            node.textContent ||
            node.attrs.title ||
            node.attrs.caption ||
            node.type.name
          ).slice(0, 70),
        );
      bindUIEvent(li.firstChild, "click", () =>
        li.previousElementSibling?.before(li),
      );
      bindUIEvent(li.children[1], "click", () =>
        li.nextElementSibling?.after(li),
      );
      bindUIEvent(li, "dragstart", (e) => {
        source = li;
        e.dataTransfer.setData("text/plain", String(index));
      });
      bindUIEvent(li, "dragover", (e) => e.preventDefault());
      bindUIEvent(li, "drop", (e) => {
        e.preventDefault();
        if (source && source !== li) li.before(source);
      });
      list.append(li);
    });
    bindUIEvent(document.querySelector(".applyOrder"), "click", () => {
      editor.commands.setContent({
        type: "doc",
        content: [...list.children].map((li) => blocks[+li.dataset.index]),
      });
      list.closest("dialog").close();
    });
  });
  bindUIEvent(check, "click", () => {
    const checks = [
      ["Título", f.elements.title.value.trim()],
      ["Tema", f.elements.genre.value.trim()],
      ["Bajada", f.elements.summary.value.trim()],
      ["Texto", editor.getText().trim()],
      ["Portada", !f.querySelector(".coverPreview").hidden],
      [
        "Descripción y crédito de portada",
        f.elements.coverAlt.value.trim() && f.elements.coverCredit.value.trim(),
      ],
      [
        "Imágenes con descripción y crédito",
        [...f.querySelectorAll(".paper figure")].every(
          (x) =>
            x.querySelector("img")?.alt &&
            x.querySelector("small")?.textContent,
        ),
      ],
    ];
    popup(
      "<h2>Revisión editorial</h2>" +
        checks
          .map(
            ([name, ok]) =>
              "<div>" + (ok ? "✓ " : "Pendiente · ") + name + "</div>",
          )
          .join(""),
    );
  });
  const [word, gallery] = tools.querySelectorAll("input");
  bindUIEvent(word, "change", async () => {
    const file = word.files[0];
    word.value = "";
    if (!file) return;
    try {
      if (file.size > 5000000 || !/\.(docx|txt)$/i.test(file.name))
        throw Error();
      const value = (
        /\.txt$/i.test(file.name)
          ? await file.text()
          : (
              await (
                await import("/vendor/word.mjs")
              ).extractRawText({
                arrayBuffer: await file.arrayBuffer(),
              })
            ).value
      ).replace(/\r\n?/g, "\n");
      if (value.includes("\0")) throw Error();
      if (!value.trim() || editor.getText().length + value.length > 80000)
        throw Error();
      if (f.isConnected)
        editor
          .chain()
          .focus("end")
          .insertContent(
            value
              .trim()
              .split(/\n+/)
              .filter(Boolean)
              .map((text) => ({
                type: "paragraph",
                content: [{ type: "text", text }],
              })),
          )
          .run();
    } catch {
      popup(
        "Revisa el archivo Word o TXT. Debe tener texto, hasta 5 MB y 80 000 caracteres.",
      );
    }
  });
  bindUIEvent(gallery, "change", async () => {
    const files = [...gallery.files];
    gallery.value = "";
    if (
      files.length < 2 ||
      files.length > 6 ||
      files.some((x) => x.size > 5000000)
    )
      return popup("Selecciona de 2 a 6 fotos de hasta 5 MB cada una.");
    const credit = prompt("Crédito de la galería");
    if (credit === null) return;
    const photos = [];
    gallery.disabled = true;
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.set("image", file);
        const { src } = await api("illustrations", fd);
        photos.push({
          type: "photo",
          attrs: { src, alt: file.name, caption: "", credit, size: "compact" },
        });
      }
      if (f.isConnected)
        editor
          .chain()
          .focus()
          .insertContent([
            { type: "gallery", content: photos },
            { type: "paragraph" },
          ])
          .run();
    } catch (err) {
      popup(esc(err.message));
    } finally {
      gallery.disabled = false;
    }
  });
}
