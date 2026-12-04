import { start } from "./app.js";

/** Open the browser player once the page is ready. */
start().catch((error: unknown) => {
  console.error(error);
});
