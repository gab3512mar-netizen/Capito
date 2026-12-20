import { json, clean, limite, cleCache, NIVEAUX, MATIERES } from "../../lib/shared.js";

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  if (!(await limite(env, request, "rp", 10))) return json({ code: "limit" }, 429);

  const type = b.type === "exercice" ? "exercice" : "explication";
  const mat = MATIERES[b.matiere] ? b.matiere : "maths";
  const level = NIVEAUX[b.level] ? b.level : "4e";
  const notion = clean(b.notion, 80);
  const rec = { date: new Date().toISOString(), type, matiere: mat, niveau: level, notion };

  if (type === "exercice") {
    const id = String(b.id || "");
    const n = Number.isInteger(b.n) ? b.n : -1;
    if (!/^[0-9a-f-]{36}$/.test(id)) return json({ code: "bad" }, 400);
    const lot = await env.KV.get("x:" + id, "json");
    if (!lot || !lot[n]) return json({ code: "expire" }, 410);
    rec.enonce = lot[n].enonce; rec.attendu = lot[n].rep; rec.exoType = lot[n].type;
  } else {
    const mode = ["normal", "simple", "autrement"].includes(b.mode) ? b.mode : "normal";
    rec.mode = mode; rec.texte = clean(b.texte, 1500); rec.cle = cleCache(mat, level, mode, notion);
    if (mode !== "autrement") {
      // Au 2e signalement, l’explication est effacée de la mémoire : elle sera refaite
      const ck = "rc:" + rec.cle;
      const c = ((+(await env.KV.get(ck))) || 0) + 1;
      if (c >= 2) { await env.KV.delete(rec.cle); await env.KV.delete(ck); }
      else await env.KV.put(ck, String(c), { expirationTtl: 60 * 60 * 24 * 7 });
    }
  }
  await env.KV.put("r:" + Date.now() + "-" + crypto.randomUUID().slice(0, 8), JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 90 });
  return json({ ok: true });
}
