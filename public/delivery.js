(() => {
  const key = location.hash.slice(1);
  const message = document.querySelector('[role="status"]');
  const buttons = document.querySelectorAll("main button");
  if (!/^[a-f0-9]{64}$/.test(key)) {
    message.textContent =
      "Abre el enlace completo que recibiste de la editorial.";
    buttons.forEach((b) => (b.disabled = true));
    return;
  }
  for (const btn of buttons)
    btn.addEventListener("click", async () => {
      buttons.forEach((b) => (b.disabled = true));
      message.textContent = "Preparando tu archivo…";
      try {
        const res = await fetch("/api/download", {
          method: "POST",
          credentials: "omit",
          headers: { "X-Editorial": "1", "Content-Type": "application/json" },
          body: JSON.stringify({ key, format: btn.value }),
        });
        if (!res.ok) {
          message.textContent = (await res.json()).error;
          return;
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await res.blob());
        a.download = "No-Para-Todos." + btn.value;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        message.textContent = "Descarga iniciada.";
      } catch {
        message.textContent =
          "No se pudo descargar. Revisa tu conexión e inténtalo de nuevo.";
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    });
})();
