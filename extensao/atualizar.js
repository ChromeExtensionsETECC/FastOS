// Atualiza a extensão a partir do GitHub: baixa os arquivos da pasta "extensao/" do repositório e grava
// por cima da pasta onde a extensão está instalada (escolhida uma vez pelo usuário), depois recarrega.
const REPO = "ChromeExtensionsETECC/FastOS";
const BRANCH = "main";
const PASTA = "extensao/";
const $ = (id) => document.getElementById(id);
const logEl = $("log");
const log = (t, cls) => { const d = document.createElement("div"); if (cls) d.className = cls; d.textContent = t; logEl.appendChild(d); logEl.scrollTop = logEl.scrollHeight; };
const versaoAtual = chrome.runtime.getManifest().version;
let versaoNova = "";

const cmp = (a, b) => {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
};

// ---- guarda a pasta escolhida (IndexedDB) ----
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open("fastos-update", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function kv(modo, chave, valor) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction("kv", modo === "get" ? "readonly" : "readwrite");
    const st = tx.objectStore("kv");
    const rq = modo === "get" ? st.get(chave) : st.put(valor, chave);
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}

async function verificar() {
  $("vAtual").textContent = versaoAtual;
  $("vNova").textContent = "…";
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${PASTA}manifest.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    versaoNova = (await r.json()).version;
    $("vNova").textContent = versaoNova;
    const nova = cmp(versaoNova, versaoAtual) > 0;
    $("situacao").textContent = nova ? "Há uma versão mais nova disponível." : "Você já está na versão mais recente.";
    $("atualizar").textContent = nova ? "Atualizar agora" : "Reinstalar a versão do GitHub";
  } catch (e) {
    $("vNova").textContent = "?";
    $("situacao").textContent = "Não consegui consultar o GitHub (" + e.message + ").";
  }
}

async function pegarPasta(forcarNova) {
  let h = forcarNova ? null : await kv("get", "pasta");
  if (h) {
    let p = await h.queryPermission({ mode: "readwrite" });
    if (p !== "granted") p = await h.requestPermission({ mode: "readwrite" });
    if (p !== "granted") h = null;
  }
  if (!h) {
    h = await window.showDirectoryPicker({ mode: "readwrite", id: "fastos-ext" });
  }
  // confere se é mesmo a pasta da extensão
  let manifest;
  try {
    const fh = await h.getFileHandle("manifest.json");
    manifest = JSON.parse(await (await fh.getFile()).text());
  } catch (e) { throw new Error("Essa pasta não tem o manifest.json da extensão."); }
  if (!/O\.S\. R/i.test(manifest.name || "")) throw new Error("Essa não parece ser a pasta da extensão O.S. Rápido.");
  await kv("put", "pasta", h);
  return h;
}

async function gravar(dir, caminho, dados) {
  const partes = caminho.split("/");
  const nome = partes.pop();
  let d = dir;
  for (const p of partes) d = await d.getDirectoryHandle(p, { create: true });
  const fh = await d.getFileHandle(nome, { create: true });
  const w = await fh.createWritable();
  await w.write(dados);
  await w.close();
}

async function atualizar(forcarNova) {
  const btn = $("atualizar");
  btn.disabled = true; logEl.textContent = "";
  try {
    if (!window.showDirectoryPicker) {
      throw new Error("Este navegador bloqueia o acesso a pastas. No Brave, abra brave://flags/#file-system-access-api, ative, reinicie e tente de novo. " +
        "Ou baixe o ZIP em https://github.com/" + REPO + "/archive/refs/heads/" + BRANCH + ".zip, extraia por cima da pasta da extensão e recarregue em brave://extensions.");
    }
    const dir = await pegarPasta(forcarNova);
    log("Pasta: " + dir.name);
    log("Lendo a lista de arquivos no GitHub…");
    const tr = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`, { cache: "no-store" });
    if (!tr.ok) throw new Error("GitHub respondeu " + tr.status + " (limite de consultas? tente mais tarde)");
    const arquivos = (await tr.json()).tree.filter((x) => x.type === "blob" && x.path.startsWith(PASTA)).map((x) => x.path.slice(PASTA.length));
    if (!arquivos.includes("manifest.json")) throw new Error("O repositório não tem " + PASTA + "manifest.json");
    // baixa tudo antes de gravar, para não deixar a pasta pela metade se algo falhar
    const baixados = [];
    for (const a of arquivos) {
      const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${PASTA}${a}?t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) throw new Error("Falha ao baixar " + a + " (" + r.status + ")");
      baixados.push([a, await r.arrayBuffer()]);
    }
    log("Baixados " + baixados.length + " arquivos. Gravando…");
    baixados.sort((x, y) => (x[0] === "manifest.json") - (y[0] === "manifest.json")); // manifest por último
    for (const [a, dados] of baixados) await gravar(dir, a, dados);
    log("Atualização instalada. Recarregando a extensão…", "ok");
    setTimeout(() => chrome.runtime.reload(), 1200);
  } catch (e) {
    if (e && e.name === "AbortError") log("Cancelado.", "err");
    else log("Erro: " + (e && e.message ? e.message : e), "err");
    btn.disabled = false;
  }
}

$("atualizar").addEventListener("click", () => atualizar(false));
$("trocarPasta").addEventListener("click", () => atualizar(true));
$("verificar").addEventListener("click", verificar);
verificar();
