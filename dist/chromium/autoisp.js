// Roda no site do AutoISP (https://autoisp.eteccnet.com.br).
// Lê o "Atenuação Rx ONU" (sinal da fibra), o status da ONU (LOS / Sem energia) e o nome do assinante
// da tela aberta e guarda em chrome.storage.local ("autoisp") para o O.S. Rápido usar ao gerar a O.S.
// Também mostra, aqui mesmo, o pedaço do checklist referente ao sinal.
(function () {
  "use strict";
  if (window !== window.top) return;

  // O sinal aparece em duas telas do AutoISP: "Atenuação Rx ONU" (tela da ONU) e "ONU Status" (cartão
  // Equipamento da tela de Assinantes, com o valor numa etiqueta verde, ex.: -20.00 dBm)
  const NOME_ROTULO = "(?:Atenuação Rx ONU|ONU Status)";
  const ROT_BUSCA = new RegExp(NOME_ROTULO, "i");
  const LABEL = new RegExp("^\\s*" + NOME_ROTULO + "\\s*:?(?:\\s+[^\\n]{0,40})?\\s*$", "i"); // rótulo, com ou sem o valor no mesmo elemento
  const SEM_ROTULO = new RegExp("^\\s*" + NOME_ROTULO + "\\s*:?\\s*", "i");
  const DBM = /(-?\d+(?:[.,]\d+)?)\s*dBm/i;

  // Região (cartão) da ONU: sobe a partir do rótulo "Atenuação Rx ONU" até achar o bloco com os campos da ONU
  function cartaoOnu() {
    const rotulos = [...document.querySelectorAll("*")].filter(
      (e) => e.children.length <= 1 && LABEL.test(e.textContent || "") && e.getClientRects().length
    );
    for (const el of rotulos) {
      let p = el.parentElement, primeiro = null;
      for (let up = 0; p && up < 5; up++, p = p.parentElement) {
        const t = p.innerText || "";
        if (!ROT_BUSCA.test(t)) continue;
        primeiro = primeiro || { el, p, up };
        if (/Alarmes|Dist[âa]ncia|OLT/i.test(t)) return { el, p, up }; // o cartão com os campos da ONU
      }
      if (primeiro) return primeiro;
    }
    return null;
  }

  // Sinal: pega o primeiro "xx dBm" depois do rótulo, mas só se vier ANTES do rótulo
  // da linha seguinte (evita pegar o valor da OLT quando a ONU está sem leitura).
  function readSinal() {
    const rotulos = [...document.querySelectorAll("*")].filter(
      (e) => e.children.length <= 1 && LABEL.test(e.textContent || "") && e.getClientRects().length
    );
    for (const el of rotulos) {
      let p = el.parentElement;
      for (let up = 0; p && up < 5; up++, p = p.parentElement) {
        const txt = p.innerText || "";
        const mr = txt.match(ROT_BUSCA);
        if (!mr) continue;
        const resto = txt.slice(mr.index + mr[0].length);
        const m = resto.match(DBM);
        if (!m) continue;
        const entre = resto.slice(0, m.index);
        if (/Atenuação|Distância|Alarmes|OLT/i.test(entre)) return ""; // valor não é desta linha
        return m[1].replace(",", ".") + " dBm";
      }
    }
    return "";
  }

  // Status da ONU: "Sem energia" (Dying Gasp / power off) ou "LOS" (perda de sinal).
  // "Sem energia" tem prioridade: a ONU sem energia costuma terminar em LOS depois.
  const RE_ENERGIA = /dying\s*gasp|power\s*(?:off|fail)|sem\s+energia|falta\s+de\s+energia|queda\s+de\s+energia/i;
  const RE_LOS_SIGLA = /\bLOS\b/;                       // maiúsculo, para não confundir com a palavra "los"
  const RE_LOS_TEXTO = /loss\s+of\s+signal|perda\s+de\s+sinal/i;
  const RE_LOS = { test: (t) => RE_LOS_SIGLA.test(t) || RE_LOS_TEXTO.test(t) };
  const ROTULO_ESTADO = /^\s*(Alarmes?|Status(?:\s+da\s+ONU)?|Estado(?:\s+da\s+ONU)?|Motivo(?:\s+da\s+[úu]ltima)?(?:\s+(?:queda|desconex[aã]o))?|[ÚU]ltimo\s+evento)\s*:?/i;

  // Textos que ficam junto dos rótulos de estado/alarme (rótulo e valor no mesmo elemento,
  // na mesma linha do pai, ou o valor no elemento vizinho)
  function trechosDeEstado() {
    const trechos = [];
    for (const el of document.querySelectorAll("*")) {
      if (el.children.length > 1 || !el.getClientRects().length) continue;
      const t = (el.textContent || "").trim();
      if (!t || t.length > 80 || !ROTULO_ESTADO.test(t)) continue;
      let txt = t;
      const p = el.parentElement;
      if (p) {
        const pt = (p.innerText || "").trim();
        if (pt.length <= 200) txt = pt;
        if (pt.length <= t.length + 2 && p.nextElementSibling) txt += " " + (p.nextElementSibling.innerText || "").trim().slice(0, 80);
      }
      trechos.push(txt);
    }
    return trechos.join(" | ");
  }
  const classificar = (t) => (RE_ENERGIA.test(t) ? "Sem energia" : RE_LOS.test(t) ? "LOS" : "");

  // 1) o VALOR da própria linha "Atenuação Rx ONU": quando não há leitura, o AutoISP mostra ali
  //    "LOS" ou "Sem Energia" no lugar do dBm
  function valorLinhaOnu() {
    const rotulos = [...document.querySelectorAll("*")].filter(
      (e) => e.children.length <= 1 && LABEL.test(e.textContent || "") && e.getClientRects().length
    );
    for (const el of rotulos) {
      let p = el.parentElement;
      for (let up = 0; p && up < 3; up++, p = p.parentElement) {
        const linhas = (p.innerText || "").split(/[\r\n\t]+/).map((l) => l.trim()).filter(Boolean);
        const i = linhas.findIndex((l) => LABEL.test(l));
        if (i < 0) continue;
        const mesmaLinha = (linhas[i].replace(SEM_ROTULO, "") || "").trim();
        if (mesmaLinha) return mesmaLinha;
        if (linhas[i + 1] && !/^(Atenuação|Dist[âa]ncia|Alarmes|OLT)/i.test(linhas[i + 1])) return linhas[i + 1];
      }
    }
    return "";
  }
  function readStatus() {
    // ordem: valor da linha da ONU -> campos de alarme/estado -> texto do cartão da ONU (plano B)
    const s = classificar(valorLinhaOnu()) || classificar(trechosDeEstado());
    if (s) return s;
    const c = cartaoOnu();
    return c ? classificar(c.p.innerText || "") : "";
  }

  // Nome: linha logo abaixo de "Assinante ID: ..." no cartão do topo
  function readNome() {
    // tela de Assinantes: "Assinante: NOME COMPLETO" na mesma linha ("Assinante ID:" não entra, tem ID antes do ":")
    // (o rótulo e o valor podem estar em elementos separados: sobe até achar a linha inteira)
    const nomeOk = (v) => v && !/^\d+$/.test(v) && !/:\s*$/.test(v);
    const rotulos = [...document.querySelectorAll("*")].filter(
      (e) => e.children.length === 0 && /^\s*Assinante:\s*$/.test(e.textContent || "") && e.getClientRects().length
    );
    for (const r of rotulos) {
      let q = r.parentElement;
      for (let up = 0; q && up < 3; up++, q = q.parentElement) {
        const linhas = (q.innerText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const i = linhas.findIndex((l) => /^Assinante:/.test(l));
        if (i < 0) continue;
        const v = linhas[i].replace(/^Assinante:\s*/, "") || linhas[i + 1] || "";
        if (nomeOk(v)) return v;
        break;
      }
    }
    const el =[...document.querySelectorAll("*")].find(
      (e) => e.children.length <= 1 && /^\s*Assinante ID:/i.test(e.textContent || "") && e.getClientRects().length
    );
    if (!el) return "";
    let p = el;
    for (let up = 0; p && up < 4; up++, p = p.parentElement) {
      const linhas = (p.innerText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const i = linhas.findIndex((l) => /^Assinante ID:/i.test(l));
      if (i >= 0 && linhas[i + 1] && !/:\s*\d*$/.test(linhas[i + 1]) && !/^\d+$/.test(linhas[i + 1])) return linhas[i + 1];
    }
    return "";
  }

  // ---------- checklist (parte do sinal) ----------
  // posição, tamanho e minimizado são os mesmos em todos os sites (guardados em chrome.storage "ckPos")
  const ck = EteccCK.criar({
    id: "etecc-checklist-autoisp", posKey: "etecc_ck_pos_autoisp",
    aoGravar: (p) => { try { chrome.storage.local.set({ ckPos: p }); } catch (e) {} },
  });
  try { chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.ckPos) ck.definirPref(c.ckPos.newValue); }); } catch (e) {}
  let tema = "suporte";
  let cfgCk = true; // "Checklist no AutoISP" nas configurações
  function mostrarChecklist(sinal, status, nome) {
    if (!cfgCk) { ck.render(document, null, tema); return; }
    // só aparece nas telas de cliente (com o cartão da ONU ou o nome do assinante), não no login etc.
    if (!sinal && !status && !nome && !cartaoOnu()) { ck.render(document, null, tema); return; }
    const tem = !!(sinal || status);
    const valor = status ? (sinal ? `${status} · ${sinal}` : status) : sinal;
    ck.render(document, [
      { t: "Sinal", ok: tem, v: tem ? valor : "não achei na tela" },
      { t: "Cliente", ok: !!nome, v: nome || "não achei na tela" },
    ], tema);
  }

  function tick() {
    try {
      const sinal = readSinal();
      const status = readStatus();
      const nome = readNome();
      chrome.storage.local.get(["ckCor", "ckPos", "cfg"], (s) => { tema = (s && s.ckCor) || "suporte"; cfgCk = !(s && s.cfg && s.cfg.ckAutoisp === false); if (s && s.ckPos) ck.definirPref(s.ckPos); });
      mostrarChecklist(sinal, status, nome);
      if (!sinal && !status) return;
      // regrava a cada leitura para manter o horário atualizado (valor vale "agora")
      chrome.storage.local.set({ autoisp: { sinal, status, nome, t: Date.now() } });
    } catch (e) { /* extensão recarregada ou página ainda montando */ }
  }
  setInterval(tick, 2000);
  tick();
})();
