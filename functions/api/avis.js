import { json, clean, limite, NIVEAUX, MATIERES } from "../../lib/shared.js";

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  if (typeof b.utile !== "boolean") return json({ code: "bad" }, 400);
  const notion = clean(b.notion, 80).toLowerCase();
  if (!notion) return json({ code: "bad" }, 400);
  if (!(await limite(env, request, "av", 30))) return json({ code: "limit" }, 429);
  const mat = MATIERES[b.matiere] ? b.matiere : "maths";
  const level = NIVEAUX[b.level] ? b.level : "4e";

  // Un seul tableau de compteurs, sans aucune information sur l’élève
  const st = (await env.KV.get("stats:v1", "json")) || {};
  const k = mat + ":" + level + ":" + notion;
  const e = st[k] || { oui: 0, non: 0 };
  if (b.utile) e.oui++; else e.non++;
  st[k] = e;
  const cles = Object.keys(st);
  if (cles.length > 300) {
    cles.sort((a, c) => (st[a].oui + st[a].non) - (st[c].oui + st[c].non));
    for (const c of cles.slice(0, cles.length - 300)) delete st[c];
  }
  await env.KV.put("stats:v1", JSON.stringify(st));
  return json({ ok: true });
}
