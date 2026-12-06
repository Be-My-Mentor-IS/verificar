// Liga a página aos dados publicados: ../c/<id>.json, ../chaves.json, ../revogados.json.
import { verificar } from "./verificar.js";

const $ = (id) => document.getElementById(id);
const dataBr = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "-");

async function json(caminho) {
  const r = await fetch(caminho, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "não encontrado" : `erro ${r.status}`);
  return r.json();
}

function linha(dl, rotulo, valor) {
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = rotulo;
  dd.textContent = valor;
  dl.append(dt, dd);
}

function mostrar(doc, res) {
  $("resultado").hidden = false;
  const st = $("status");
  st.className = "status " + (res.ok ? "ok" : "erro");
  st.textContent = res.ok ? "✔ Certificado válido" : "✗ " + res.erros.join("; ");
  const avisos = $("avisos");
  avisos.replaceChildren(...res.avisos.map((a) => Object.assign(document.createElement("div"),
                                                              { className: "status aviso", textContent: a })));
  const dl = $("dados");
  dl.replaceChildren();
  const tbody = $("sessoes").querySelector("tbody");
  tbody.replaceChildren();
  $("sessoes").hidden = true;
  if (!doc || !res.sha) return;
  if (doc.titular) {
    linha(dl, "Nome", doc.titular.nome);
    if (doc.titular.codigo) linha(dl, "Código do participante", doc.titular.codigo);
    if (doc.titular.matricula) linha(dl, "Matrícula", doc.titular.matricula);  // certificados v1
  }
  linha(dl, "Papel", doc.papel === "mentor" ? "Mentor(a)" : "Mentorado(a)");
  linha(dl, "Carga horária", `${doc.carga.horas} h (${doc.carga.minutos_sessoes} min de sessões)`);
  linha(dl, "Período", `${dataBr(doc.periodo.inicio)} a ${dataBr(doc.periodo.fim)}`);
  if (doc.atividade) linha(dl, "Atividade", doc.atividade);
  const sug = doc.categoria_sugerida || doc.enquadramento;  // v2 | v1
  if (sug) linha(dl, "Categoria sugerida", `${sug.instituicao ? sug.instituicao + ": " : ""}${sug.categoria || doc.categoria || ""}`
                 + ` (Grupo ${sug.grupo}, alínea ${sug.alinea}: ${sug.descricao})`);
  const resp = (doc.emissor.responsavel || {});
  const empresa = [doc.emissor.razao_social, doc.emissor.cnpj && "CNPJ " + doc.emissor.cnpj].filter(Boolean).join(", ");
  linha(dl, "Emissor", `${doc.emissor.nome}${empresa ? " (" + empresa + ")" : ""}${resp.nome ? ", responsável: " + resp.nome + (resp.cargo ? " (" + resp.cargo + ")" : "") : ""}`
                       + ` · chave ${doc.emissor.chave_id}`);
  linha(dl, "Emitido em", dataBr(doc.emitido_em));
  linha(dl, "Código", doc.id);
  linha(dl, "SHA-256", res.sha);
  for (const s of doc.sessoes) {
    const tr = document.createElement("tr");
    for (const [v, num] of [[dataBr(s.data)], [String(s.minutos), true], [(s.tipo || "-").replace(/_/g, " ")],
                            [(s.temas || []).join(", ") || "-"], [s.id.slice(0, 16) + "…"]]) {
      const td = document.createElement("td");
      td.textContent = v;
      if (num) td.className = "num";
      tr.append(td);
    }
    tbody.append(tr);
  }
  $("sessoes").hidden = doc.sessoes.length === 0;
}

async function chavesEStatus() {
  const [chaves, revogados] = await Promise.all([json("../chaves.json"), json("../revogados.json")]);
  return { chaves, revogados };
}

async function porCodigo(texto) {
  const [id, sha] = texto.trim().replace(/^#/, "").split(".");
  if (!/^[a-z2-7]{26}$/.test(id || "")) {
    mostrar(null, { ok: false, erros: ["código inválido"], avisos: [] });
    return;
  }
  try {
    const [{ chaves, revogados }, doc] = await Promise.all([chavesEStatus(), json(`../c/${id}.json`)]);
    mostrar(doc, await verificar(doc, chaves, revogados, sha || null));
  } catch (e) {
    mostrar(null, { ok: false, erros: [`certificado ${e.message}`], avisos: [] });
  }
}

async function porArquivo(arq) {
  try {
    const doc = JSON.parse(await arq.text());
    const { chaves, revogados } = await chavesEStatus();
    const esperado = location.hash.slice(1).split(".")[1] || null;
    mostrar(doc, await verificar(doc, chaves, revogados, esperado));
  } catch (e) {
    mostrar(null, { ok: false, erros: ["arquivo inválido ou dados de verificação indisponíveis"], avisos: [] });
  }
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  porCodigo($("codigo").value);
});
const solta = $("solta");
solta.addEventListener("click", () => $("arquivo").click());
$("arquivo").addEventListener("change", (e) => e.target.files[0] && porArquivo(e.target.files[0]));
solta.addEventListener("dragover", (e) => { e.preventDefault(); solta.classList.add("ativa"); });
solta.addEventListener("dragleave", () => solta.classList.remove("ativa"));
solta.addEventListener("drop", (e) => {
  e.preventDefault();
  solta.classList.remove("ativa");
  if (e.dataTransfer.files[0]) porArquivo(e.dataTransfer.files[0]);
});
if (location.hash.length > 1) {
  $("codigo").value = location.hash.slice(1);
  porCodigo(location.hash.slice(1));
}
