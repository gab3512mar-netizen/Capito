import { STYLE, json, clean, parseJSON, allow, runAI } from "../../lib/shared.js";

const MODES = {
  normal: "Explication normale.",
  autrement: "Explique avec une autre approche et un autre exemple que l’explication précédente.",
  simple: "Encore plus simple : mots du quotidien, phrases très courtes, comme pour un enfant de 10 ans."
};

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  const notion = clean(b.notion, 80);
  const level = ["6e", "5e", "4e", "3e"].includes(b.level) ? b.level : "4e";
  const mode = MODES[b.mode] ? b.mode : "normal";
  if (!notion) return json({ code: "bad" }, 400);

  // Cache partagé : la même notion demandée par plusieurs élèves ne coûte qu'une fois
  const key = "e2:" + level + ":" + mode + ":" + notion.toLowerCase();
  const cacheable = mode !== "autrement";
  if (cacheable) {
    const hit = await env.KV.get(key, "json");
    if (hit) return json(hit);
  }

  const gate = await allow(env, request);
  if (gate !== "ok") return json({ code: gate }, 429);

  const prev = mode === "autrement" ? clean(b.previous, 300) : "";
  const prompt = "Notion : " + notion + "\nNiveau : " + level + " (programme français)\nConsigne : " + MODES[mode] +
    (prev ? "\nExplication précédente : " + prev : "") +
    "\nDonne l’idée en UNE phrase, puis un exemple résolu pas à pas avec TES propres nombres ou phrases (3 à 5 étapes courtes). Chaque étape montre le calcul avec les vrais nombres. La DERNIÈRE étape donne le résultat final chiffré. Vérifie que ton exemple est juste. Termine par l’erreur classique en une phrase." +
    "\nRéponds UNIQUEMENT avec ce JSON : {\"titre\":\"\",\"idee\":\"\",\"etapes\":[\"\"],\"erreur\":\"\"}";

  let r;
  try { r = parseJSON(await runAI(env, [{ role: "system", content: STYLE }, { role: "user", content: prompt }], 700)); }
  catch { return json({ code: "ai" }, 502); }
  if (!r || typeof r.idee !== "string" || !Array.isArray(r.etapes)) return json({ code: "ai" }, 502);

  const out = {
    titre: String(r.titre || notion).slice(0, 120),
    idee: String(r.idee).slice(0, 400),
    etapes: r.etapes.slice(0, 6).map(x => String(x).slice(0, 300)),
    erreur: String(r.erreur || "").slice(0, 300)
  };
  if (cacheable) await env.KV.put(key, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 7 });
  return json(out);
}
