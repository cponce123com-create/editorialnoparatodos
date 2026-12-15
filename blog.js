export const directKinds = ["Opinión", "Panfleto"];
export const isDirectPost = (kind) => directKinds.includes(kind);

export async function signatureId(tx, authorId, penName) {
  if (!penName) return "";
  const data = { authorId, penName };
  await tx.signature.createMany({ data: [data], skipDuplicates: true });
  return (
    await tx.signature.findUniqueOrThrow({
      where: { authorId_penName: data },
      select: { id: true },
    })
  ).id;
}

// A pseudonymous publication never returns the account's public profile or id.
export function publicByline(w) {
  if (w.penName && w.signatureId) {
    return {
      ...w,
      authorId: w.signatureId,
      edition: null,
      series: null,
      seriesId: null,
      author: {
        id: w.signatureId,
        name: w.penName,
        bio: "",
        photo: "",
        banner: "",
        website: "",
        links: [],
        city: "",
        country: "",
      },
    };
  }
  if (w.edition)
    return {
      ...w,
      author: {
        ...w.author,
        name: w.edition.authorName,
        bio: w.edition.biography || "",
      },
    };
  return w;
}

export const publicAuthorWhere = (id) =>
  id.startsWith("firma-")
    ? { signatureId: id, penName: { not: "" } }
    : { authorId: id, penName: "" };
