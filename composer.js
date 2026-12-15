import { TableKit } from "@tiptap/extension-table";
import { extras } from "./studio.js";
import { Editor, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { youtubeURL } from "./media.js";

const validSrc = (src) =>
  /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(src);
const Photo = Node.create({
  name: "photo",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return Object.fromEntries(
      ["src", "alt", "caption", "credit", "size"].map((k) => [
        k,
        { default: "" },
      ]),
    );
  },
  parseHTML() {
    return [
      {
        tag: "figure",
        getAttrs: (el) => {
          const img = el.querySelector("img");
          if (!img || !validSrc(img.src)) return false;
          const caption = el.querySelector("figcaption")?.cloneNode(true);
          const credit = caption?.querySelector("small");
          credit?.remove();
          return {
            src: img.src,
            alt: img.alt,
            caption: caption?.textContent.trim() || "",
            credit: credit?.textContent.trim() || "",
            size: el.dataset.size || "normal",
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const a = node.attrs;
    return [
      "figure",
      { "data-size": a.size },
      ["img", { src: a.src, alt: a.alt }],
      ["figcaption", {}, a.caption, ["small", {}, a.credit]],
    ];
  },
});
const Card = Node.create({
  name: "mediaCard",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      kind: { default: "link" },
      href: { default: "" },
      title: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "section[data-block]",
        getAttrs(el) {
          const href = el.querySelector("a")?.getAttribute("href");
          if (!/^(https:\/\/|\/obra\/[\w-]+$)/i.test(href)) return false;
          return { kind: el.dataset.block, href, title: el.textContent };
        },
      },
    ];
  },
  renderHTML({ node: { attrs: a } }) {
    return [
      "section",
      { "data-block": a.kind },
      ["a", { href: a.href }, a.title],
    ];
  },
  renderText({ node }) {
    return node.attrs.title;
  },
});
export function mount(f, { api, esc, popup, formatText, works }) {
  const find = (s) => f.querySelector(s),
    fields = f.elements;
  const rich = fields.articleHtml,
    body = fields.content,
    bar = find(".formatbar"),
    bubble = find(".floating");
  const plain = (text) =>
    text
      .split(/\n\n+/)
      .map((x) => "<p>" + formatText(x).replaceAll("\n", "<br>") + "</p>")
      .join("");
  const sync = (editor) => {
    rich.value = editor.getHTML();
    body.value = editor.getText({ blockSeparator: "\n\n" });
    body.dispatchEvent(new Event("input", { bubbles: true }));
    stats();
  };
  function stats() {
    const n = body.value.trim().split(/\s+/).filter(Boolean).length;
    find(".wordcount").textContent =
      n +
      " palabras · " +
      body.value.length +
      " caracteres · " +
      Math.max(1, Math.ceil(n / 210)) +
      " min";
  }
  stats();
  let photoPos = null;
  const editor = new Editor({
    element: find(".paper"),
    injectCSS: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: false, defaultProtocol: "https" },
      }),
      TableKit,
      Node.create({
        name: "gallery",
        group: "block",
        content: "photo+",
        draggable: true,
        parseHTML() {
          return [{ tag: "section[data-block=gallery]" }];
        },
        renderHTML() {
          return ["section", { "data-block": "gallery" }, 0];
        },
      }),
      Photo,
      Card,
      Placeholder.configure({ placeholder: "Escribe tu historia…" }),
    ],
    content: rich.value || plain(body.value),
    editorProps: {
      attributes: {
        spellcheck: "true",
        lang: "es",
        "aria-label": "Texto de la publicación",
        role: "textbox",
      },
      handleKeyDown(view, event) {
        if (
          event.key === "Enter" &&
          !event.shiftKey &&
          !event.isComposing &&
          view.state.selection.empty
        ) {
          const paragraph = view.state.selection.$from.parent;
          const href =
            paragraph.type.name === "paragraph" &&
            youtubeURL(paragraph.textContent);
          if (href) {
            const from = view.state.selection.$from.before();
            editor
              .chain()
              .insertContentAt({ from, to: from + paragraph.nodeSize }, [
                {
                  type: "mediaCard",
                  attrs: { kind: "video", href, title: "Video de YouTube" },
                },
                { type: "paragraph" },
              ])
              .run();
            return true;
          }
        }
        if (
          event.key === "/" &&
          !view.state.selection.$from.parent.content.size
        ) {
          block();
          return true;
        }
        return false;
      },
      handleClickOn(view, pos, node, nodePos, event, direct) {
        if (node.type.name === "mediaCard") {
          event.preventDefault();
          block(node.attrs, nodePos);
          return true;
        }
        if (direct && node.type.name === "photo") {
          photo(node.attrs, nodePos);
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const file = event.clipboardData?.files[0];
        if (file?.type.startsWith("image/")) {
          photo({}, null, file);
          return true;
        }
        const href = youtubeURL(
          event.clipboardData?.getData("text/plain") || "",
        );
        if (
          href &&
          view.state.selection.$from.parent.type.name === "paragraph" &&
          !view.state.selection.$from.parent.content.size
        ) {
          editor
            .chain()
            .insertContent([
              {
                type: "mediaCard",
                attrs: { kind: "video", href, title: "Video de YouTube" },
              },
              { type: "paragraph" },
            ])
            .run();
          return true;
        }
        return false;
      },
      handleDrop(view, event) {
        const file = event.dataTransfer?.files[0];
        if (file?.type.startsWith("image/")) {
          event.preventDefault();
          const point = view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          if (point) editor.commands.setTextSelection(point.pos);
          photo({}, null, file);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => sync(editor),
    onSelectionUpdate: ({ editor }) => {
      const sel = window.getSelection();
      if (editor.state.selection.empty || !sel.rangeCount || sel.isCollapsed) {
        bubble.hidden = true;
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      bubble.hidden = false;
      bubble.style.left =
        Math.max(
          6,
          Math.min(
            innerWidth - bubble.offsetWidth - 6,
            rect.left + rect.width / 2 - bubble.offsetWidth / 2,
          ),
        ) + "px";
      const top = rect.top - bubble.offsetHeight - 8;
      bubble.style.top =
        Math.max(
          5,
          top >= 5
            ? top
            : Math.min(rect.bottom + 8, innerHeight - bubble.offsetHeight - 5),
        ) + "px";
    },
  });
  function photo(attrs = {}, pos = null, file = null) {
    photoPos = pos;
    bubble.hidden = true;
    const saved = editor.state.selection.from;
    popup(
      `<h3>${pos === null ? "Insertar" : "Editar"} imagen</h3><form class="photoForm"><small>La imagen se sube a Cloudinary al insertarla. Máximo 5 MB.</small><input aria-label="Archivo" type="file" name="file" accept="image/png,image/jpeg,image/webp" ${file || attrs.src ? "" : "required"}><label>Pie de foto<input name="caption" maxlength="300" value="${esc(attrs.caption)}"></label><label>Crédito o fuente<input name="credit" maxlength="180" value="${esc(attrs.credit)}"></label><label>Descripción accesible<input name="alt" required maxlength="300" value="${esc(attrs.alt)}"></label><label>Ancho<select name="size"><option value="normal">Columna</option><option value="wide">Amplio</option><option value="compact">Compacto</option></select></label><button class="btn">${pos === null ? "Insertar" : "Actualizar"}</button>${pos === null ? "" : '<button type="button" class="removePhoto">Quitar imagen</button>'}<output></output></form>`,
    );
    const form = document.querySelector(".photoForm"),
      modal = form.closest("dialog");
    form.elements.size.value = attrs.size || "normal";
    if (pos !== null)
      bindUIEvent(form.querySelector(".removePhoto"), "click", () => {
        editor.chain().setNodeSelection(pos).deleteSelection().run();
        modal.close();
      });
    bindUIEvent(form, "submit", async (e) => {
      e.stopPropagation();
      e.preventDefault();
      const btn = e.submitter;
      btn.disabled = true;
      try {
        const selected = form.elements.file.files[0] || file;
        let src = attrs.src;
        if (selected) {
          if (selected.size > 5000000)
            throw Error("El archivo supera los 5 MB.");
          const fd = new FormData();
          fd.set("image", selected);
          src = (await api("illustrations", fd)).src;
        }
        if (!validSrc(src)) throw Error("Imagen no disponible");
        if (!form.isConnected || !modal.open) return;
        const next = {
          src,
          caption: form.elements.caption.value,
          credit: form.elements.credit.value,
          alt: form.elements.alt.value,
          size: form.elements.size.value,
        };
        if (photoPos !== null)
          editor
            .chain()
            .setNodeSelection(photoPos)
            .updateAttributes("photo", next)
            .run();
        else
          editor
            .chain()
            .insertContentAt(saved, [
              { type: "photo", attrs: next },
              { type: "paragraph" },
            ])
            .run();
        modal.close();
        editor.commands.focus();
      } catch (err) {
        form.querySelector("output").textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  }
  function block(a = {}, pos = null) {
    const saved = editor.state.selection.from;
    const catalog = works.filter((w) => w.kind === "Libro");
    popup(`<h2>Insertar bloque</h2><form class="blockForm">
 <select name="kind" aria-label="Bloque"><option value="video">YouTube</option><option value="audio">Audio</option><option value="link">Tarjeta de enlace</option><option value="book">Libro del catálogo</option></select>
 <label>Dirección HTTPS<input type="url" name="href" value="${esc(a.href)}"></label>
 <label>Texto visible<input name="caption" maxlength="160" value="${esc(a.title)}"></label>
 <label>Libro<select name="book"><option value="">Elige un libro</option>${catalog.map((w) => `<option value="/obra/${w.id}">${esc(w.title)}</option>`).join("")}</select></label>
 <button class="btn">Insertar</button><output></output></form>${pos === null ? "" : '<button id="removeBlock">Eliminar bloque</button>'}`);
    const form = document.querySelector(".blockForm"),
      { kind, href, caption, book } = form.elements;
    kind.value = a.kind || "video";
    book.value = a.href || "";
    bindUIEvent(kind, "change", () => {
      book.parentElement.hidden = kind.value !== "book";
      href.parentElement.hidden = caption.parentElement.hidden =
        !book.parentElement.hidden;
      href.disabled = !book.parentElement.hidden;
      href.placeholder =
        kind.value === "audio" ? "https://…/audio.mp3" : "https://…";
    });
    kind.dispatchEvent(new Event("change"));
    const close = () => form.closest("dialog").close();
    if (pos !== null)
      bindUIEvent(document.querySelector("#removeBlock"), "click", () => {
        close();
        editor
          .chain()
          .focus()
          .deleteRange({ from: pos, to: pos + 1 })
          .run();
      });
    bindUIEvent(form, "submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      let target = href.value.trim(),
        title = caption.value.trim();
      const error = (msg) => (form.querySelector("output").textContent = msg);
      if (kind.value === "book") {
        target = book.value;
        title = catalog.find((x) => "/obra/" + x.id === target)?.title;
        if (!title) return error("Selecciona un libro.");
      } else {
        if (!/^https:\/\//i.test(target) || !URL.canParse(target))
          return error("Usa un enlace HTTPS válido.");
        const u = new URL(target);
        if (u.username || u.password) return error("Usa un enlace público.");
        if (kind.value === "video") {
          const id =
            u.hostname === "youtu.be"
              ? u.pathname.slice(1)
              : /^(www\.|m\.)?youtube\.com$/.test(u.hostname)
                ? u.searchParams.get("v") || u.pathname.split("/")[2]
                : "";
          if (!/^[\w-]{11}$/.test(id || ""))
            return error("Revisa el enlace de YouTube.");
          target = "https://youtu.be/" + id;
        }
        title = title || u.hostname;
      }
      close();
      const node = {
        type: "mediaCard",
        attrs: { kind: kind.value, href: target, title },
      };
      const chain = editor.chain().focus();
      if (pos === null)
        chain
          .setTextSelection(saved)
          .insertContent([node, { type: "paragraph" }])
          .run();
      else chain.insertContentAt({ from: pos, to: pos + 1 }, node).run();
    });
  }
  const actions = {
    B: (c) => c.toggleBold(),
    I: (c) => c.toggleItalic(),
    U: (c) => c.toggleUnderline(),
    Tachado: (c) => c.toggleStrike(),
    "Quitar formato": (c) => c.unsetAllMarks(),
    H2: (c) => c.toggleHeading({ level: 2 }),
    H3: (c) => c.toggleHeading({ level: 3 }),
    "❝": (c) => c.toggleBlockquote(),
    "• Lista": (c) => c.toggleBulletList(),
    "1. Lista": (c) => c.toggleOrderedList(),
    "—": (c) => c.setHorizontalRule(),
    "↶": (c) => c.undo(),
    "↷": (c) => c.redo(),
  };
  function command(name) {
    if (name === "+ Bloque") return block();
    if (name === "+ Imagen") return photo();
    const chain = editor.chain().focus();
    if (name === "Enlace") {
      const selection = {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      };
      const value = prompt(
        "URL del enlace. Deja el campo vacío para quitarlo.",
        editor.getAttributes("link").href || "https://",
      );
      if (value === null) return;
      if (!value)
        return chain
          .setTextSelection(selection)
          .extendMarkRange("link")
          .unsetLink()
          .run();
      if (!/^https?:\/\//i.test(value) || !URL.canParse(value))
        return popup("Introduce una URL válida con https:// o http://");
      return chain
        .setTextSelection(selection)
        .extendMarkRange("link")
        .setLink({ href: value })
        .run();
    }
    actions[name](chain).run();
  }
  const formats = {
    B: ["bold"],
    I: ["italic"],
    U: ["underline"],
    Tachado: ["strike"],
    H2: ["heading", { level: 2 }],
    H3: ["heading", { level: 3 }],
    "❝": ["blockquote"],
    "• Lista": ["bulletList"],
    "1. Lista": ["orderedList"],
    Enlace: ["link"],
  };
  const toggles = [];
  for (const container of [bar, bubble]) {
    const names =
      container === bar
        ? ["+ Imagen", "+ Bloque", ...Object.keys(actions), "Enlace"]
        : ["B", "I", "U", "H2", "❝", "Enlace"];
    for (const name of names) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = name;
      btn.title =
        {
          B: "Negrita",
          I: "Cursiva",
          U: "Subrayado",
          "❝": "Cita",
          "—": "Separador",
          "↶": "Deshacer",
          "↷": "Rehacer",
        }[name] || name;
      btn.setAttribute("aria-label", btn.title);
      if (formats[name]) toggles.push([btn, formats[name]]);
      bindUIEvent(btn, "mousedown", (e) => e.preventDefault());
      bindUIEvent(btn, "click", () => command(name));
      container.append(btn);
    }
  }
  function updateFormats() {
    for (const [btn, format] of toggles) {
      const active = String(editor.isActive(...format));
      if (btn.getAttribute("aria-pressed") !== active)
        btn.setAttribute("aria-pressed", active);
    }
  }
  editor.on("transaction", updateFormats);
  updateFormats();
  extras(editor, f, { api, popup, esc, photo });
  function signature() {
    const panfleto = fields.kind.value === "Panfleto";
    const direct = ["Panfleto", "Opinión"].includes(fields.kind.value);
    find(".signatureChoice").hidden = !panfleto;
    fields.penName.required = panfleto && fields.signature.value === "pen";
    fields.penName.parentElement.hidden = !fields.penName.required;
    const publish = f.querySelector(
      "button[value=publish],button[value=review]",
    );
    publish.value = direct ? "publish" : "review";
    publish.textContent = direct ? "Publicar" : "Enviar a revisión";
  }
  bindUIEvent(fields.kind, "change", signature);
  bindUIEvent(fields.signature, "change", signature);
  signature();
  const hide = () => (bubble.hidden = true);
  window.addEventListener("scroll", hide, { passive: true });
  const cover = find(".coverPreview");
  let localSrc;
  bindUIEvent(fields.image, "change", () => {
    if (localSrc) URL.revokeObjectURL(localSrc);
    localSrc = fields.image.files[0]
      ? URL.createObjectURL(fields.image.files[0])
      : null;
    cover.src = localSrc || cover.dataset.original;
    cover.hidden = !cover.getAttribute("src");
  });
  bindUIEvent(find(".previewColumn"), "click", () => {
    popup(
      `<div class="row"><button data-action="ae5c667dc0b1a">Celular</button><button data-action="aead4c15585fe">Escritorio</button></div><article class="articleBody"><h1>${esc(fields.title.value)}</h1><p>${esc(fields.summary.value)}</p><p class="previewSignature">${esc(fields.kind.value === "Panfleto" && fields.signature.value === "pen" ? fields.penName.value : f.dataset.author)}</p>${cover.hidden ? "" : `<figure><img src="${esc(cover.src)}" alt="${esc(fields.coverAlt.value)}"><figcaption>${esc(fields.coverCaption.value)}<small>${esc(fields.coverCredit.value)}</small></figcaption></figure>`}${editor.getHTML()}</article>`,
    );
  });
  f.restoreColumn = () => {
    editor.commands.setContent(rich.value || plain(body.value));
    signature();
  };
  f.syncColumn = () => sync(editor);
  f.dispose = () => {
    window.removeEventListener("scroll", hide);
    if (localSrc) URL.revokeObjectURL(localSrc);
    editor.destroy();
  };
  f.querySelectorAll("[type=submit]").forEach((b) => (b.disabled = false));
}
