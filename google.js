import { equalCredential } from "./credentials.js";
import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const challenge = (value) =>
  createHash("sha256").update(value).digest("base64url");
export const googleReady = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export async function verifyId(idToken, audience, nonce, key = keys) {
  const { payload } = await jwtVerify(idToken, key, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience,
    requiredClaims: ["exp", "iat", "sub", "nonce"],
    maxTokenAge: "10m",
  });
  if (
    !payload.sub ||
    !payload.email ||
    payload.email_verified !== true ||
    payload.nonce !== nonce ||
    (payload.azp && payload.azp !== audience)
  )
    throw Error("Identidad inválida");
  return payload;
}
export function googleRoutes({
  app,
  base,
  db,
  token,
  digest,
  limit,
  cookie,
  email,
  check,
  hash,
  pass,
}) {
  const redirect = base + "/auth/google/callback";
  const transient = { ...cookie, path: "/auth/google/callback" };
  app.locals.googleIdentity = async (code, verifier) => {
    const client_id = process.env.GOOGLE_CLIENT_ID;
    const result = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!result.ok) throw Error("Intercambio fallido");
    return verifyId(
      (await result.json()).id_token,
      client_id,
      digest("nonce" + verifier),
    );
  };
  app.post("/api/google", limit(15), async (r, s) => {
    check(googleReady(), 503, "Google está pendiente de configuración");
    let session = null;
    if (r.user) {
      const account = await db.user.findUniqueOrThrow({
        where: { id: r.user.id },
      });
      check(
        !account.googleSub &&
          equalCredential(
            await hash(pass(r.body.current), account.password.split(":")[0]),
            account.password,
          ),
        403,
        "Verifica tu contraseña",
      );
      session = digest(r.cookies.sid);
    }
    const state = token(),
      verifier = token();
    await db.googleAttempt.deleteMany({
      where: { expires: { lt: new Date() } },
    });
    await db.googleAttempt.create({
      data: {
        hash: digest(state + verifier),
        session,
        expires: new Date(Date.now() + 600000),
      },
    });
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: "code",
      scope: "openid email profile",
      prompt: "select_account",
      state,
      nonce: digest("nonce" + verifier),
      code_challenge: challenge(verifier),
      code_challenge_method: "S256",
    });
    s.cookie("google_flow", verifier, { ...transient, maxAge: 600000 }).json({
      url: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
    });
  });
  app.get("/auth/google/callback", limit(25), async (r, s) => {
    s.set("Cache-Control", "no-store").clearCookie("google_flow", transient);
    const fail = (key) => s.redirect("/#google-" + key);
    const verifier = r.cookies.google_flow,
      { code, state } = r.query;
    if (
      !googleReady() ||
      !verifier ||
      typeof state !== "string" ||
      typeof code !== "string"
    )
      return fail("cancelado");
    const where = {
      hash: digest(state + verifier),
      expires: { gt: new Date() },
    };
    const attempt = await db.googleAttempt.findFirst({ where });
    if (!attempt || !(await db.googleAttempt.deleteMany({ where })).count)
      return fail("error");
    try {
      const profile = await app.locals.googleIdentity(code, verifier);
      const addr = email(profile.email);
      let u = await db.user.findUnique({ where: { googleSub: profile.sub } });
      if (attempt.session) {
        if (!r.cookies.sid || attempt.session !== digest(r.cookies.sid))
          return fail("error");
        const active = await db.session.findFirst({
          where: { hash: attempt.session, expires: { gt: new Date() } },
        });
        if (!active || u) return fail("error");
        const updated = await db.user.updateMany({
          where: { id: active.userId, email: addr, googleSub: null },
          data: { googleSub: profile.sub },
        });
        return updated.count ? s.redirect("/#biblioteca") : fail("correo");
      }
      if (!u) {
        if (await db.user.findUnique({ where: { email: addr } }))
          return fail("vincular");
        u = await db.user.create({
          data: {
            googleSub: profile.sub,
            name: String(profile.name || addr.split("@")[0]).slice(0, 60),
            email: addr,
            password: "google-only",
            role: "READER",
          },
        });
      }
      await db.pendingReader.deleteMany({ where: { email: addr } });
      const sid = token(),
        maxAge = 86400000;
      await db.session.create({
        data: {
          hash: digest(sid),
          userId: u.id,
          expires: new Date(Date.now() + maxAge),
        },
      });
      s.cookie("sid", sid, { ...cookie, maxAge }).redirect(
        u.role === "READER" ? "/#biblioteca" : "/#panel",
      );
    } catch {
      return fail("error");
    }
  });
}
