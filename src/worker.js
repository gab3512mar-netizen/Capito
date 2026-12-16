import * as explain from "../functions/api/explain.js";
import * as chat from "../functions/api/chat.js";
import { json } from "../lib/shared.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/api/explain") return explain.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/chat") return chat.onRequestPost({ request, env });
    return env.ASSETS ? env.ASSETS.fetch(request) : json({ code: "notfound" }, 404);
  }
};
