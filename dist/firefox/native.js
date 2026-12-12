// Roda no Native (https://eteccnet.native-infinity.com.br). Lê o número do telefone (softphone, canto inferior
// direito) e guarda em chrome.storage.local ("native") para o O.S. Rápido usar no TELEFONE da abertura do
// atendimento no MK. Também mostra um checklist (mesmo lugar e mesma cor das outras telas).
(function () {
  "use strict";
  if (window !== window.top) return;

  // 5513996713800 / 013996713800 -> (13) 99671-3800
  function formatar(bruto) {
    let n = String(bruto).replace(/\D/g, "");
    if (n.startsWith("55") && (n.length === 12 || n.length === 13)) n = n.slice(2);
    if (n.startsWith("0") && (n.length === 11 || n.length === 12)) n = n.slice(1);
    if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
    return n;
  }

  // Cartão do softphone: o campo do número é o input#softphone-input; a primeira linha do cartão é o estado
  // ("Livre", "Em atendimento"...)
  function lerSoftphone() {
    const inp = document.getElementById("softphone-input");
    if (!inp || !inp.getClientRects().length) return null;
    const num = String(inp.value || "").replace(/\D/g, "");
    let estado = "";
    let p = inp.parentElement;
    for (let up = 0; p && up < 5 && !estado; up++, p = p.parentElement) {
      const l = (p.innerText || "").split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean)[0] || "";
      if (l && !/^\d/.test(l)) estado = l;
    }
    return { num: num.length >= 8 ? num : "", estado };
  }

  // ---------- checklist ----------
  // posição, tamanho e minimizado são os mesmos em todos os sites (guardados em chrome.storage "ckPos")
  const ck = EteccCK.criar({
    id: "etecc-checklist-native", posKey: "etecc_ck_pos_native",
    aoGravar: (p) => { try { chrome.storage.local.set({ ckPos: p }); } catch (e) {} },
  });
  try { chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.ckPos) ck.definirPref(c.ckPos.newValue); }); } catch (e) {}
  let tema = "suporte";

  function tick() {
    try {
      chrome.storage.local.get(["ckCor", "ckPos"], (s) => { tema = (s && s.ckCor) || "suporte"; if (s && s.ckPos) ck.definirPref(s.ckPos); });
      const sp = lerSoftphone();
      if (!sp) { ck.render(document, null, tema); return; } // sem o telefone na tela: esconde
      const fmt = sp.num ? formatar(sp.num) : "";
      const livre = /^livre/i.test(sp.estado);
      ck.render(document, [{ t: "Telefone", ok: !!fmt, v: fmt ? (sp.estado ? `${fmt} · ${sp.estado}` : fmt) : "sem número" }], tema);
      // com o telefone "Livre" o campo só guarda o último número: só vale como telefone da abertura
      // enquanto há chamada (tocando / em atendimento), para não competir com um número lido agora no Huggy
      if (fmt && !livre) chrome.storage.local.set({ native: { tel: fmt, t: Date.now() } });
    } catch (e) { /* extensão recarregada ou página ainda montando */ }
  }
  setInterval(tick, 2000);
  tick();
})();
