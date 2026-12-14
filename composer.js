import { Editor, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";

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
export function mount(f, { api, esc, popup, formatText }) {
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
    find(".wordcount").textContent =
      body.value.trim().split(/\s+/).filter(Boolean).length + " palabras";
  };
  let photoPos = null;
  const editor = new Editor({
    element: find(".paper"),
    injectCSS: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: false, defaultProtocol: "https" },
      }),
      Photo,
      Placeholder.configure({ placeholder: "Escribe tu historia…" }),
    ],
    content: rich.value || plain(body.value),
    editorProps: {
      attributes: { "aria-label": "Texto de la publicación", role: "textbox" },
      handleClickOn(view, pos, node, nodePos, event, direct) {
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
      bubble.style.top = Math.max(5, rect.top - 53) + "px";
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
      form.querySelector(".removePhoto").onclick = () => {
        editor.chain().setNodeSelection(pos).deleteSelection().run();
        modal.close();
      };
    form.onsubmit = async (e) => {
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
    };
  }
  const actions = {
    B: (c) => c.toggleBold(),
    I: (c) => c.toggleItalic(),
    U: (c) => c.toggleUnderline(),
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
    if (name === "+ Imagen") return photo();
    const chain = editor.chain().focus();
    if (name === "Enlace") {
      const value = prompt(
        "URL del enlace. Deja el campo vacío para quitarlo.",
        editor.getAttributes("link").href || "https://",
      );
      if (value === null) return;
      if (!value) return chain.extendMarkRange("link").unsetLink().run();
      if (!/^https?:\/\//i.test(value) || !URL.canParse(value))
        return popup("Introduce una URL válida con https:// o http://");
      return chain.extendMarkRange("link").setLink({ href: value }).run();
    }
    actions[name](chain).run();
  }
  for (const container of [bar, bubble]) {
    const names =
      container === bar
        ? ["+ Imagen", ...Object.keys(actions), "Enlace"]
        : ["B", "I", "H2", "❝", "Enlace"];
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
      btn.onmousedown = (e) => e.preventDefault();
      btn.onclick = () => command(name);
      container.append(btn);
    }
  }
  const hide = () => (bubble.hidden = true);
  window.addEventListener("scroll", hide, { passive: true });
  const cover = find(".coverPreview");
  let localSrc;
  fields.image.onchange = () => {
    if (localSrc) URL.revokeObjectURL(localSrc);
    localSrc = fields.image.files[0]
      ? URL.createObjectURL(fields.image.files[0])
      : null;
    cover.src = localSrc || cover.dataset.original;
    cover.hidden = !cover.getAttribute("src");
  };
  find(".previewColumn").onclick = () => {
    popup(
      `<article class="articleBody"><h1>${esc(fields.title.value)}</h1><p>${esc(fields.summary.value)}</p>${cover.hidden ? "" : `<figure><img src="${esc(cover.src)}" alt="${esc(fields.coverAlt.value)}"><figcaption>${esc(fields.coverCaption.value)}<small>${esc(fields.coverCredit.value)}</small></figcaption></figure>`}${editor.getHTML()}</article>`,
    );
  };
  f.restoreColumn = () =>
    editor.commands.setContent(rich.value || plain(body.value));
  f.syncColumn = () => sync(editor);
  f.dispose = () => {
    window.removeEventListener("scroll", hide);
    if (localSrc) URL.revokeObjectURL(localSrc);
    editor.destroy();
  };
  f.querySelectorAll("[type=submit]").forEach((b) => (b.disabled = false));
}
