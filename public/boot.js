(() => {
  const root = document.documentElement;
  root.dataset.boot = "pending";
  let timer = setTimeout(() => finish(true), 20000);
  function finish(failed = false) {
    if (root.dataset.boot !== "pending") return;
    clearTimeout(timer);
    if (failed) {
      const main = document.querySelector("main");
      if (main) {
        if (
          location.hash &&
          !["#inicio", "#catalogo", "#revista"].includes(location.hash)
        ) {
          main.replaceChildren();
          const p = document.createElement("p");
          p.textContent = "No se pudo cargar esta sección.";
          main.append(p);
        }
        const notice = document.createElement("p"),
          retry = document.createElement("a");
        notice.setAttribute("role", "alert");
        notice.textContent = "La interfaz no está disponible. ";
        retry.href = location.href;
        retry.textContent = "Volver a intentar";
        notice.append(retry);
        main.prepend(notice);
      }
    }
    root.dataset.boot = failed ? "failed" : "ready";
    document.querySelector("main")?.removeAttribute("aria-busy");
    document.getElementById("initialLoading")?.remove();
  }
  window.finishInitialLoading = finish;
})();
