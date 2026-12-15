import mammoth from "mammoth/mammoth.browser.js";
export const extractRawText = mammoth.extractRawText;
export async function wordArticle(data) {
  const images = new Map();
  const result = await mammoth.convertToHtml(
    { arrayBuffer: data.buffer },
    {
      externalFileAccess: false,
      convertImage: mammoth.images.imgElement(async (image) => {
        const src = "embedded-" + images.size;
        const bytes = new Uint8Array(await image.readAsArrayBuffer());
        if (
          bytes.length <= 5000000 &&
          /^image\/(png|jpeg|webp)$/.test(image.contentType)
        )
          images.set(src, bytes);
        else images.set(src, null);
        return { src };
      }),
    },
  );
  return {
    html: result.value,
    images,
    warnings: result.messages.length
      ? ["Comprueba los estilos y objetos del documento Word."]
      : [],
  };
}
