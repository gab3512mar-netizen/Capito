import { STYLE, json, clean, allow, runAI, calc, norm, leaks } from "../../lib/shared.js";

const FIXE = "Ce n’est pas la bonne réponse. Relis l’exemple de l’explication, puis réessaie.";

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  const id = String(b.id || "");
  const n = Number.isInteger(b.n) ? b.n : -1;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ code: "bad" }, 400);
  const rec = await env.KV.get("x:" + id, "json");
  if (!rec || !rec[n]) return json({ code: "expire" }, 410);
  const ex = rec[n];
  const ans = clean(b.reponse, 60);
  if (!ans) return json({ code: "bad" }, 400);

  // Le verdict est calculé par le code, jamais par l’IA
  let ok = false, exp = NaN;
  if (ex.type === "nombre") {
    exp = parseFloat(ex.rep);
    let v = calc(ans);
    if (isNaN(v)) { const m = ans.replace(",", ".").match(/-?\d+(?:\.\d+)?/); v = m ? parseFloat(m[0]) : NaN; }
    ok = !isNaN(v) && Math.abs(v - exp) <= (Number.isInteger(exp) ? 1e-9 : 0.01);
  } else if (ex.type === "choix") {
    ok = ans.trim().toUpperCase() === ex.rep;
  } else {
    ok = norm(ans) === norm(ex.rep);
  }
  if (ok) return json({ ok: true, message: "Bravo, c’est juste !" });
  if (ex.type === "choix") return json({ ok: false, message: FIXE });

  // Réponse fausse : l’IA écrit seulement un indice, sans donner la réponse
  if ((await allow(env, request)) !== "ok") return json({ ok: false, message: FIXE });
  try {
    const sys = STYLE + "\nL’élève s’entraîne. Sa réponse est FAUSSE (c’est certain). La bonne réponse est « " + ex.rep + " » : ne la donne JAMAIS et ne montre pas le calcul complet. Donne UN indice court (2 phrases maximum) pour l’aider à trouver son erreur. Tutoie-le.";
    let t = (await runAI(env, [{ role: "system", content: sys }, { role: "user", content: "Exercice : " + ex.enonce + "\nRéponse de l’élève : " + ans }], 200)).trim().slice(0, 500);
    const fuite = ex.type === "nombre" ? leaks(t, exp) : (norm(ex.rep).length >= 3 && norm(t).includes(norm(ex.rep)));
    return json({ ok: false, message: !t || fuite ? FIXE : t });
  } catch { return json({ ok: false, message: FIXE }); }
}
