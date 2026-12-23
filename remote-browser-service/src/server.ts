import { application } from "./app.js";
import { settings } from "./config/settings.js";
const { server, sessions } = application();
server.listen(settings.port, settings.host, () =>
  console.log("Browser service listening on port", settings.port),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    server.close();
    void sessions.shutdown();
  });
