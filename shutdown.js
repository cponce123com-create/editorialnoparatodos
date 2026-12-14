export function installShutdown(
  server,
  db,
  cleanup,
  { signals = process, logger = console.error } = {},
) {
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    cleanup();
    const timer = setTimeout(() => server.closeAllConnections?.(), 10000);
    timer.unref?.();
    server.close(async (err) => {
      clearTimeout(timer);
      if (err) logger(err);
      try {
        await db.$disconnect();
      } catch (error) {
        logger(error);
      }
    });
    server.closeIdleConnections?.();
  };
  signals.once("SIGTERM", shutdown);
  signals.once("SIGINT", shutdown);
  return shutdown;
}
