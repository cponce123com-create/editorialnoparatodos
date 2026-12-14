(() => {
  const page = document.getElementById("offlineList");
  const ready =
    "serviceWorker" in navigator
      ? navigator.serviceWorker
          .register("/sw.js")
          .then(() => navigator.serviceWorker.ready)
          .catch(() => null)
      : Promise.resolve(null);
  const install = document.getElementById("installNpt");
  if (install)
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      install.hidden = false;
      bindUIEvent(install, "click", async () => {
        install.hidden = true;
        await e.prompt();
      });
    });
  function library(op, arg) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("npt-free", 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore("texts", { keyPath: "id" });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result,
          tx = db.transaction(
            "texts",
            op === "getAll" ? "readonly" : "readwrite",
          );
        const req = tx.objectStore("texts")[op](arg);
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }
  window.storeReading = async (id, button) => {
    button.disabled = true;
    try {
      if (!(await ready))
        throw Error(
          "Este navegador no permite preparar la lectura sin conexión.",
        );
      const data = await api("offline/" + id);
      await library("put", data);
      button.textContent = "Actualizar copia";
      popup(
        '<h2>Lectura guardada</h2><p>El texto estará disponible para quien use este navegador, incluso después de cerrar sesión. Podrás borrarlo en Mis copias.</p><a class="btn" href="/offline.html">Ver mis copias</a>',
      );
    } catch (e) {
      popup(esc(e.message || "No se pudo guardar la copia."));
    } finally {
      button.disabled = false;
    }
  };
  if (!page) return;
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  async function draw() {
    const data = await library("getAll"),
      id = location.pathname.startsWith("/obra/")
        ? location.pathname.split("/")[2]
        : location.hash.slice(1);
    const book = data.find((x) => x.id === id);
    if (book) {
      page.replaceChildren();
      add(page, "h1", book.title);
      add(page, "p", book.author);
      add(page, "article", book.content);
      return;
    }
    page.querySelectorAll("section").forEach((s) => s.remove());
    if (!data.length)
      add(
        page,
        "section",
        "Abre una lectura gratuita con internet y pulsa Guardar sin conexión.",
      );
    for (const w of data) {
      const row = add(page, "section", "");
      add(row, "a", w.title + " · " + w.author).href = "/offline.html#" + w.id;
      bindUIEvent(add(row, "button", "Eliminar"), "click", async () => {
        if (confirm("¿Eliminar esta copia del dispositivo?")) {
          await library("delete", w.id);
          location.href = "/offline.html";
        }
      });
    }
  }
  addEventListener("hashchange", () => location.reload());
  draw().catch(() =>
    add(page, "p", "El almacenamiento del navegador no está disponible."),
  );
})();
