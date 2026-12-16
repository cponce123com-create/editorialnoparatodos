(() => {
  const root = document.documentElement;
  root.dataset.boot = "pending";
  let theme = "night";
  try {
    theme = localStorage.getItem("nptTheme") === "day" ? "day" : "night";
  } catch {}
  root.dataset.theme = theme;
  const slow = setTimeout(() => {
    const status = document.querySelector("#initialLoading p");
    if (status)
      status.textContent =
        "La editorial está tardando en responder. Seguimos conectando…";
  }, 4000);
  let timer = setTimeout(() => finish(true), 20000);
  function finish(failed = false) {
    if (root.dataset.boot !== "pending") return;
    clearTimeout(timer);
    clearTimeout(slow);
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
