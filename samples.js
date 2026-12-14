export const MAX_SAMPLE_WORDS = 1500;
export const words = (text) =>
  (text || "").trim().split(/\s+/u).filter(Boolean).length;
export function validateSample(text) {
  if (
    typeof text !== "string" ||
    !text.trim() ||
    words(text) > MAX_SAMPLE_WORDS
  )
    throw Object.assign(
      new Error(
        "Confirma una muestra de entre 1 y 1.500 palabras antes de publicar el libro de pago.",
      ),
      { codeHttp: 400 },
    );
  return text.trim();
}
export function publicText(w) {
  if (!w.cents) return { content: w.content, articleHtml: w.articleHtml };
  // Una muestra antigua o inválida nunca habilita el texto original.
  const text = w.sampleText || "";
  return {
    content: words(text) <= MAX_SAMPLE_WORDS ? text : "",
    articleHtml: null,
  };
}
export function readingFields(w) {
  const text = publicText(w);
  return {
    id: w.id,
    title: w.title,
    kind: w.kind,
    genre: w.genre,
    summary: w.summary,
    cover: w.cover,
    coverAlt: w.coverAlt,
    coverCredit: w.coverCredit,
    coverCaption: w.coverCaption,
    gallery: w.gallery,
    cents: w.cents,
    authorId: w.authorId,
    author: w.author,
    seriesId: w.seriesId,
    season: w.season,
    episode: w.episode,
    series: w.series,
    edition: w.edition,
    launch: w.launch,
    created: w.created,
    updated: w.updated,
    minutes: w.cents
      ? Math.max(1, Math.ceil(words(text.content) / 210))
      : w.minutes,
    ...text,
  };
}
