import { env } from "./config/env";
import { createApp } from "./app";
import { logger } from "./utils/logger";

const app = createApp();

app.listen(env.PORT, () => {
  logger.info(`GrowEasy API listening on :${env.PORT}`, {
    model: env.OPENAI_MODEL,
    clientOrigin: env.CLIENT_ORIGIN,
  });
});
