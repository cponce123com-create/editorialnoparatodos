import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
export function visitorSecret() {
  const key = process.env.VISITOR_SECRET;
  if (!key || Buffer.byteLength(key) < 32)
    throw Error("Configura VISITOR_SECRET con al menos 32 bytes aleatorios");
  return key;
}
const mac = (text, key) => createHmac("sha256", key).update(text).digest("hex");
export function issueVisitor(key = visitorSecret()) {
  const id = randomBytes(32).toString("hex");
  return id + "." + mac(id, key);
}
export function validVisitor(value, key) {
  if (
    typeof value !== "string" ||
    !/^([a-f0-9]{64})\.([a-f0-9]{64})$/.test(value)
  )
    return false;
  const [id, signature] = value.split(".");
  return timingSafeEqual(
    Buffer.from(signature, "hex"),
    Buffer.from(mac(id, key || visitorSecret()), "hex"),
  );
}
export function voteIP(ip, day) {
  return mac("votos:" + day + ":" + ip, visitorSecret());
}
