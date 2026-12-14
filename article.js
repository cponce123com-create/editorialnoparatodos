import clean from "sanitize-html";
export function allowedImage(src) {
  try {
    const u = new URL(src);
    return (
      u.origin === "https://res.cloudinary.com" &&
      !u.username &&
      !u.password &&
      /^\/[^/]+\/image\/upload\//.test(u.pathname)
    );
  } catch {
    return false;
  }
}
export function cleanArticle(raw) {
  return clean(raw, {
    allowedTags: [
      "p",
      "strong",
      "em",
      "u",
      "s",
      "blockquote",
      "h2",
      "h3",
      "ul",
      "ol",
      "li",
      "a",
      "hr",
      "br",
      "figure",
      "section",
      "img",
      "figcaption",
      "small",
      "code",
      "pre",
      "table",
      "tr",
      "th",
      "td",
      "tbody",
      "thead",
      "sup",
    ],
    allowedAttributes: {
      section: [
        {
          name: "data-block",
          values: ["video", "audio", "link", "book", "gallery"],
        },
      ],
      a: ["href", "rel", "target"],
      img: ["src", "alt"],
      figure: ["data-size"],
    },
    allowedSchemes: ["https", "http"],
    allowProtocolRelative: false,
    nestingLimit: 20,
    transformTags: {
      a: (tagName, atts) => ({
        tagName,
        attribs: {
          ...(/^\/obra\/[\w-]+$/.test(atts.href || "") ||
          /^https?:\/\//i.test(atts.href || "")
            ? { href: atts.href }
            : {}),
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
      }),
      figure: (tagName, atts) => ({
        tagName,
        attribs: {
          "data-size": ["wide", "compact"].includes(atts["data-size"])
            ? atts["data-size"]
            : "normal",
        },
      }),
    },
    exclusiveFilter: (frame) =>
      frame.tag === "img" && !allowedImage(frame.attribs.src),
  });
}
export function plainArticle(html) {
  return clean(
    html
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<\/(p|h2|h3|li|td|th|figcaption|section|blockquote)>/g, "\n\n"),
    { allowedTags: [], allowedAttributes: {} },
  )
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
