import { closeHistory } from "@tiptap/pm/history";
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
    : "<p>Comparación extensa. Se muestran ambas versiones.</p><del>" +
        esc(a) +
        "</del><br><ins>" +
        esc(b) +
        "</ins>";
}
export function draftChecks(fields, cover, doc) {
  const checks = [
    ["Título", "title"],
    ["Tema", "genre"],
    ["Bajada", "summary"],
    ["Texto", "content"],
    ["Portada", "image"],
    ["Descripción de portada", "coverAlt"],
    ["Crédito de portada", "coverCredit"],
  ].map(([label, key]) => ({
    label,
    key,
    ok: key === "image" ? cover : !!fields[key].value.trim(),
  }));
  doc.descendants((node, pos) => {
    if (node.type.name === "photo") {
      const missing = [];
      if (!node.attrs.alt?.trim()) missing.push("descripción");
      if (!node.attrs.credit?.trim()) missing.push("crédito");
      if (missing.length)
        checks.push({
          label: "Imagen sin " + missing.join(" ni "),
          pos,
          ok: false,
        });
    }
  });
  return checks;
}

function writingDesk(editor, f, { focus, photo }) {
  const bar = document.createElement("div");
  bar.className = "writingDesk";
  bar.innerHTML = `<div class="blockTools" role="group" aria-label="Bloque actual">
 <select aria-label="Ir a un bloque" class="blockIndex"></select>
 <button type="button" aria-label="Subir bloque" title="Subir bloque">↑</button>
 <button type="button" aria-label="Bajar bloque" title="Bajar bloque">↓</button>
 <button type="button" class="duplicateBlock">Duplicar</button>
 <button type="button" class="toggleFocus" aria-pressed="false">Enfoque</button></div>
 <details class="draftReview"><summary>Antes de publicar · <span></span></summary>
 <p>Estas sugerencias no cambian los requisitos de publicación.</p><div></div></details>`;
  f.querySelector(".formatbar").before(bar);
  const select = bar.querySelector("select");
  const [up, down, copy, toggle] = bar.querySelectorAll("button");
  const review = bar.querySelector(".draftReview");
  const cover = f.querySelector(".coverPreview");
  const checks = () => draftChecks(f.elements, !cover.hidden, editor.state.doc);
  const showChecks = () => {
    const rows = checks();
    const pending = rows.filter((x) => !x.ok);
    review.querySelector("span").textContent = pending.length
      ? pending.length + " pendientes"
      : "Todo listo";
    if (!review.open) return;
    const box = review.querySelector("div");
    box.replaceChildren();
    for (const row of rows) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = (row.ok ? "✓ " : "Revisar · ") + row.label;
      bindUIEvent(btn, "click", () => {
        if (row.pos != null) {
          const node = editor.state.doc.nodeAt(row.pos);
          if (node?.type.name === "photo") photo(node.attrs, row.pos);
          return;
        }
        const el =
          row.key === "content"
            ? f.querySelector(".tiptap")
            : row.key === "image"
              ? cover.parentElement
              : f.elements[row.key];
        el.scrollIntoView({ block: "center" });
        if (row.key === "image") f.elements.image.click();
        else el.focus({ preventScroll: true });
      });
      box.append(btn);
    }
  };
  let pendingFrame;
  const refresh = () => {
    cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(() => {
      if (!f.isConnected) return;
      showChecks();
      const options = [];
      editor.state.doc.forEach((node, pos, i) => {
        const name =
          {
            heading: "H" + node.attrs.level,
            paragraph: "Párrafo",
            photo: "Imagen",
            gallery: "Galería",
            mediaCard: "Multimedia",
            table: "Tabla",
            bulletList: "Lista",
            orderedList: "Lista",
            blockquote: "Cita",
            horizontalRule: "Separador",
            codeBlock: "Código",
          }[node.type.name] || "Bloque";
        options.push(
          new Option(
            i +
              1 +
              " · " +
              name +
              " · " +
              (
                node.textContent ||
                node.attrs.caption ||
                node.attrs.title ||
                ""
              ).slice(0, 46),
            String(i),
          ),
        );
      });
      select.replaceChildren(...options);
      markActive();
    });
  };
  function active() {
    const { doc, selection } = editor.state;
    return Math.min(doc.childCount - 1, selection.$from.index(0));
  }
  function markActive() {
    const i = active(),
      count = editor.state.doc.childCount;
    select.selectedIndex = i;
    up.disabled = i <= 0;
    down.disabled = i >= count - 1;
  }
  function move(direction) {
    const { doc, tr } = editor.state;
    const i = active(),
      next = direction === 0 ? i : i + direction;
    if (next < 0 || next >= doc.childCount) return;
    const start = doc.resolve(editor.state.selection.from).posAtIndex(i, 0);
    const node = doc.child(i);
    let target = start;
    if (direction === 0) {
      target += node.nodeSize;
      tr.insert(target, node);
    } else {
      const other = doc.child(next);
      const base = direction < 0 ? start - other.nodeSize : start;
      tr.replaceWith(
        base,
        base + node.nodeSize + other.nodeSize,
        direction < 0 ? [node, other] : [other, node],
      );
      target = direction < 0 ? base : base + other.nodeSize;
    }
    // Cada movimiento o copia se deshace por separado, incluso al escribir enseguida.
    editor.view.dispatch(closeHistory(tr));
    editor.view.dispatch(closeHistory(editor.state.tr));
    jump(target, node);
  }
  function jump(pos, node) {
    const chain = editor.chain().focus();
    if (node.isTextblock) chain.setTextSelection(pos + 1);
    else chain.setNodeSelection(pos);
    chain.scrollIntoView().run();
  }
  bindUIEvent(select, "change", () => {
    const i = Number(select.value),
      { doc, selection } = editor.state;
    if (i < doc.childCount)
      jump(selection.$from.posAtIndex(i, 0), doc.child(i));
  });
  for (const [btn, dir] of [
    [up, -1],
    [down, 1],
    [copy, 0],
  ]) {
    bindUIEvent(btn, "mousedown", (e) => e.preventDefault());
    bindUIEvent(btn, "click", () => move(dir));
  }
  const mode = () => {
    const on = f.classList.toggle("focused");
    focus.textContent = on ? "Salir del enfoque" : "Modo enfoque";
    toggle.textContent = on ? "Salir del enfoque" : "Enfoque";
    toggle.setAttribute("aria-pressed", String(on));
    focus.setAttribute("aria-pressed", String(on));
    if (on)
      f.querySelector(".workbox:has(input[type=file])")?.removeAttribute(
        "open",
      );
    editor.commands.focus();
  };
  bindUIEvent(focus, "click", mode);
  bindUIEvent(toggle, "click", mode);
  const escape = (e) => {
    if (
      e.key === "Escape" &&
      !e.defaultPrevented &&
      f.classList.contains("focused") &&
      !document.querySelector("dialog[open]")
    )
      mode();
  };
  document.addEventListener("keydown", escape, true);
  bindUIEvent(review, "toggle", showChecks);
  f.addEventListener("input", refresh);
  editor.on("update", refresh);
  editor.on("selectionUpdate", markActive);
  editor.on("destroy", () => {
    cancelAnimationFrame(pendingFrame);
    document.removeEventListener("keydown", escape, true);
    f.removeEventListener("input", refresh);
  });
  refresh();
}

export function extras(editor, f, { api, popup, esc, photo }) {
  const tools = document.createElement("details");
  tools.className = "workbox";
  tools.innerHTML = `<summary>Herramientas de escritura</summary><div class="row">
 <button type="button">Modo enfoque</button><button type="button">Tabla</button><button type="button">+ Fila</button><button type="button">+ Columna</button><button type="button">Quitar tabla</button><button type="button">Nota al pie</button><button type="button">Referencia</button><button type="button">Ordenar bloques</button><button type="button">Revisión de calidad</button></div>
 <label>Importar texto de Word o TXT<input type="file" accept=".docx,.txt"></label>
 <label>Insertar galería · 2 a 6 fotos<input type="file" multiple accept="image/jpeg,image/png,image/webp"></label><small>La ortografía se revisa con el diccionario de tu navegador.</small>`;
  f.querySelector(".formatbar").before(tools);
  const [focus, table, row, col, remove, note, ref, sort, check] =
    tools.querySelectorAll("button");
  writingDesk(editor, f, { focus, photo });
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
    const checks = draftChecks(
      f.elements,
      !f.querySelector(".coverPreview").hidden,
      editor.state.doc,
    ).map((x) => [x.label, x.ok]);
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
