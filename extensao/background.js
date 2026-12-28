// Segundo plano da extensão.
//  - Resolve links curtos do Maps.
//  - Consulta o sinal da ONU no AutoISP (só leitura, usando o login que já está no navegador).
const AUTOISP_URL = "https://autoisp.eteccnet.com.br";

const semAcento = (s) =>
  String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

class SemLogin extends Error {}

// Só GET: a extensão nunca altera nada no AutoISP.
async function lerAutoisp(caminho, buscar) {
  const r = await buscar(AUTOISP_URL + caminho, { method: "GET", credentials: "include", headers: { Accept: "application/json" } });
  if (r.status === 401 || /\/users\/sign_in/.test(r.url || "")) throw new SemLogin();
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

function classificarStatus(bruto) {
  const t = String(bruto || "").trim();
  if (!t || /^ok$/i.test(t)) return "";
  if (/dying\s*gasp|power\s*(off|fail)|sem\s+energia/i.test(t)) return "Sem energia";
  if (/\bLOS\b|loss\s+of\s+signal|perda\s+de\s+sinal/i.test(t)) return "LOS";
  return t; // estado que ainda não conhecemos: mostra como veio
}

// pppoeMk é o "Username" do MK: identifica a conexão exata. Sem ele, vale o nome completo.
async function consultarAutoisp(nomeMk, buscar = fetch, pppoeMk = "") {
  const pedido = String(nomeMk || "").replace(/^\s*\d+\s*-\s*/, "").trim();
  const login = String(pppoeMk || "").trim();
  const nada = (aviso) => ({ nome: pedido, sinal: "", status: "", aviso, t: Date.now() });
  if (pedido.length < 3) return nada("AutoISP: nome do cliente não lido");
  const procurar = async (campo, valor) =>
    (await lerAutoisp(`/client_search/search?${campo}=${encodeURIComponent(valor)}`, buscar)).filter((c) => c.conn_state !== "canceled");
  const mesmoLogin = (c) => semAcento(c.pppoe_username) === semAcento(login);
  try {
    let achados = [];
    if (login) {
      // O filtro abaixo garante o PPPoE certo mesmo se o AutoISP ignorar o parâmetro.
      try { achados = (await procurar("pppoe_username", login)).filter(mesmoLogin); }
      catch (e) { if (e instanceof SemLogin) throw e; }
    }
    if (!achados.length) {
      const porNome = await procurar("subscriber_name", pedido);
      achados = login ? porNome.filter(mesmoLogin) : porNome.filter((c) => semAcento(c.subscriber_name) === semAcento(pedido));
    }
    if (!achados.length) return nada(login ? "AutoISP: não encontrei conexão com esse PPPoE" : "AutoISP: não encontrei o cliente por esse nome");
    if (achados.length > 1) return nada(`AutoISP: ${achados.length} conexões com esse nome; abra a certa no AutoISP`);
    const detalhe = await lerAutoisp(`/gpon_clients/${Number(achados[0].gpon_client_id)}/detailed_info`, buscar);
    const onu = (detalhe.gpon_client && detalhe.gpon_client.onu_status) || {};
    const rx = String(onu.rx_power ?? "").match(/-?\d+(?:[.,]\d+)?/);
    const sinal = rx ? rx[0].replace(",", ".") + " dBm" : "";
    const status = classificarStatus(onu.status);
    if (!sinal && !status) return nada("AutoISP: ONU sem leitura de sinal");
    return { nome: pedido, sinal, status, aviso: "", t: Date.now() };
  } catch (e) {
    if (e instanceof SemLogin) return nada("Faça login no AutoISP neste navegador");
    return nada("AutoISP: não consegui consultar");
  }
}

if (typeof module !== "undefined") module.exports = { consultarAutoisp };

if (typeof chrome !== "undefined" && chrome.runtime) {
  chrome.runtime.onMessage.addListener((msg, sender, send) => {
    if (msg && msg.type === "autoisp" && /^https:\/\/sac\.eteccnet\.com\.br\//.test((sender && sender.url) || "")) {
      consultarAutoisp(msg.nome, fetch, msg.pppoe).then(send);
      return true; // resposta assíncrona
    }
    // Links curtos (maps.app.goo.gl) -> link final, que traz as coordenadas. Usado pela miniatura do popup
    // e do Service Desk (o navegador não deixa páginas seguirem esse redirecionamento).
    if (!msg || msg.type !== "resolverMaps" || !/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(msg.url || "")) return false;
    fetch(msg.url, { redirect: "follow" })
      .then((r) => send({ ok: true, url: r.url }))
      .catch(() => send({ ok: false }));
    return true;
  });
}
