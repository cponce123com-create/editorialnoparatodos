export async function cleanExpiredSessions(db, now = new Date()) {
  return db.session.deleteMany({ where: { expires: { lte: now } } });
}
