import { createHash } from "node:crypto";

export const directKinds = ["Opinión", "Panfleto"];
export const isDirectPost = (kind) => directKinds.includes(kind);

export function signatureId(authorId, penName) {
  return "firma-" + createHash("sha256").update(authorId + "\0" + penName).digest("hex").slice(0, 32);
}

// A pseudonymous publication never returns the account's public profile or id.
export function publicByline(w) {
  if (w.penName && w.signatureId) {
    return {
      ...w,
      authorId: w.signatureId,
      author: { id: w.signatureId, name: w.penName, bio: "", photo: "", banner: "", website: "", links: [], city: "", country: "" },
    };
  }
  if (w.edition) return { ...w, author: { ...w.author, name: w.edition.authorName, bio: w.edition.biography || "" } };
  return w;
}

export const publicAuthorWhere = (id) => id.startsWith("firma-")
  ? { signatureId: id, penName: { not: "" } }
  : { authorId: id, penName: "" };
