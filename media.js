export function youtubeURL(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const id =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : /^(www\.|m\.)?youtube\.com$/.test(url.hostname)
          ? url.searchParams.get("v") ||
            (/^\/(embed|shorts|live)\//.test(url.pathname)
              ? url.pathname.split("/")[2]
              : "")
          : "";
    return /^[\w-]{11}$/.test(id || "") ? "https://youtu.be/" + id : null;
  } catch {
    return null;
  }
}
