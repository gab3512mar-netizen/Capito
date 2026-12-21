import * as explain from "../functions/api/explain.js";
import * as chat from "../functions/api/chat.js";
import * as exercices from "../functions/api/exercices.js";
import * as verifier from "../functions/api/verifier.js";
import * as signaler from "../functions/api/signaler.js";
import * as avis from "../functions/api/avis.js";
import * as admin from "../functions/api/admin.js";
import * as message from "../functions/api/message.js";
import { json } from "../lib/shared.js";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/api/explain") return explain.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/chat") return chat.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/exercices") return exercices.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/verifier") return verifier.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/signaler") return signaler.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/avis") return avis.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/admin") return admin.onRequestPost({ request, env });
    if (request.method === "POST" && pathname === "/api/message") return message.onRequestPost({ request, env });
    return env.ASSETS ? env.ASSETS.fetch(request) : json({ code: "notfound" }, 404);
  }
};
