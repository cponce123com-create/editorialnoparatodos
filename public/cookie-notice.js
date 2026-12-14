document.addEventListener("DOMContentLoaded", () => {
  try {
    if (localStorage.getItem("visitorNotice") === "1") return;
  } catch {}
  const box = document.createElement("aside");
  box.className = "cookieNotice";
  box.setAttribute("aria-label", "Información sobre cookies");
  const text = document.createElement("p");
  text.textContent =
    "Usamos la cookie visitor para identificar este navegador en puntuaciones, aplausos y actividad.";
  const link = document.createElement("a");
  link.href = "/cookies";
  link.textContent = "Consultar cookies";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Entendido";
  close.addEventListener("click", () => {
    try {
      localStorage.setItem("visitorNotice", "1");
    } catch {}
    box.remove();
  });
  box.append(text, link, close);
  document.body.append(box);
});
