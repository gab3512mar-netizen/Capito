import { json, limite } from "../../lib/shared.js";

const TYPES = ["idee", "probleme", "autre"];
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const TEL = /\+?\d[\d .-]{7,}\d/g;

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  if (b.site) return json({ ok: true });                    // champ piège : un robot l’a rempli, on fait semblant
  const type = TYPES.includes(b.type) ? b.type : "autre";
  let t = String(b.texte ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (t.length < 5) return json({ code: "bad" }, 400);
  if (!(await limite(env, request, "msg", 3))) return json({ code: "limit" }, 429);
  t = t.replace(EMAIL, "[e-mail retiré]").replace(TEL, "[numéro retiré]");   // jamais de coordonnées personnelles
  await env.KV.put("m:" + Date.now() + "-" + crypto.randomUUID().slice(0, 8), JSON.stringify({ date: new Date().toISOString(), type, texte: t }), { expirationTtl: 60 * 60 * 24 * 90 });
  return json({ ok: true });
}
