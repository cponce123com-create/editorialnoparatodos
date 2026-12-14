export function parseUpdated(value) {
  const date =
    typeof value === "string" && value.trim() ? new Date(value) : null;
  if (!date || !Number.isFinite(+date))
    throw Object.assign(new Error("La fecha de actualización no es válida."), {
      codeHttp: 400,
    });
  return date;
}
