// Verificação de certificados do Programa de Mentoria, toda no navegador (WebCrypto: SHA-256 + Ed25519).
// Mesmo canônico do Python (src/transcritor/canonico.py): chaves ordenadas, sem espaços, strings em NFC,
// só inteiros. Usado pela página (index.html) e pelo teste tests/test_mentorias_site.py (node).

export function canonico(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "[" + v.map(canonico).join(",") + "]";
  switch (typeof v) {
    case "string": return JSON.stringify(v.normalize("NFC"));
    case "boolean": return v ? "true" : "false";
    case "number":
      if (!Number.isInteger(v)) throw new Error("número não inteiro no documento");
      return String(v);
    case "object": {
      const pares = Object.keys(v).map((k) => [k.normalize("NFC"), v[k]]);
      pares.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return "{" + pares.map(([k, x]) => JSON.stringify(k) + ":" + canonico(x)).join(",") + "}";
    }
  }
  throw new Error("tipo não suportado: " + typeof v);
}

const bytes = (s) => new TextEncoder().encode(s);
const semAssinatura = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== "assinatura"));

export function deB64url(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function sha256Hex(texto) {
  const h = await crypto.subtle.digest("SHA-256", bytes(texto));
  return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, "0")).join("");
}

// chaves: { chave_id: { publica: <b64url 32 bytes>, revogada_desde?: "AAAA-MM-DD" } }
// revogados: [ id de certificado ]
export async function verificar(doc, chaves, revogados = [], shaEsperado = null) {
  const r = { ok: false, erros: [], avisos: [], sha: null };
  const a = doc.assinatura || {};
  const ch = chaves[a.chave_id];
  if (a.alg !== "Ed25519" || !ch) {
    r.erros.push("chave do emissor desconhecida");
    return r;
  }
  const texto = canonico(semAssinatura(doc));
  let valida = false;
  try {
    const k = await crypto.subtle.importKey("raw", deB64url(ch.publica), { name: "Ed25519" }, false, ["verify"]);
    valida = await crypto.subtle.verify({ name: "Ed25519" }, k, deB64url(a.valor), bytes(texto));
  } catch (e) {
    r.erros.push("este navegador não verifica assinaturas Ed25519 (atualize-o)");
    return r;
  }
  if (!valida) {
    r.erros.push("assinatura inválida: o documento foi alterado ou não foi emitido pelo programa");
    return r;
  }
  // a pública traz o hash da completa; a completa (anexada ao PDF) tem o hash calculado aqui
  r.sha = doc.sha256_credencial || (await sha256Hex(texto));
  if (shaEsperado && r.sha !== shaEsperado) r.erros.push("o código não corresponde a este certificado");
  if (revogados.includes(doc.id)) r.erros.push("certificado revogado");
  if (ch.revogada_desde && doc.emitido_em >= ch.revogada_desde) r.erros.push("emitido com uma chave já revogada");
  if (doc.categoria_sugerida || doc.enquadramento)
    r.avisos.push("Categoria sugerida: a instituição de ensino do participante decide se aceita as horas.");
  r.ok = r.erros.length === 0;
  return r;
}
