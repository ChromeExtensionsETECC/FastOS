// Roda no Huggy (https://www.huggy.app). Lê o "Celular" do painel Contato da conversa aberta e guarda em
// chrome.storage.local ("huggy") para o O.S. Rápido usar no campo TELEFONE da abertura do atendimento no MK.
// Também mostra, aqui mesmo, um checklist (mesmo lugar e mesma cor das outras telas) para confirmar a leitura.
(function () {
  "use strict";
  if (window !== window.top) return;

  const ROTULO_CEL = /^\s*Celular\s*:?\s*$/i;
  const ROTULO_NOME = /^\s*Nome do contato\s*:?\s*$/i;

  // valor que vem na linha seguinte ao rótulo (sobe até 3 níveis a partir do rótulo)
  function valorApos(rotuloRe, validar) {
    const els = [...document.querySelectorAll("*")].filter(
      (e) => e.children.length === 0 && rotuloRe.test(e.textContent || "") && e.getClientRects().length
    );
    for (const el of els) {
      let p = el.parentElement;
      for (let up = 0; p && up < 3; up++, p = p.parentElement) {
        const linhas = (p.innerText || "").split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
        const i = linhas.findIndex((l) => rotuloRe.test(l));
        if (i >= 0 && linhas[i + 1] && validar(linhas[i + 1])) return linhas[i + 1];
      }
    }
    return "";
  }
  const ehNumero = (v) => /^\+?[\d\s().-]{8,}$/.test(v) && v.replace(/\D/g, "").length >= 8;
  const naoVazio = (v) => !/^N[ãa]o informado$/i.test(v);

  // 5513996223739 -> (13) 99622-3739 (tira o 55 do Brasil quando sobra DDD + número)
  function formatar(bruto) {
    let n = String(bruto).replace(/\D/g, "");
    if (n.startsWith("55") && (n.length === 12 || n.length === 13)) n = n.slice(2);
    if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
    return n;
  }

  // ---------- checklist ----------
  // posição, tamanho e minimizado são os mesmos em todos os sites (guardados em chrome.storage "ckPos")
  const ck = EteccCK.criar({
    id: "etecc-checklist-huggy", posKey: "etecc_ck_pos_huggy",
    aoGravar: (p) => { try { chrome.storage.local.set({ ckPos: p }); } catch (e) {} },
  });
  try { chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.ckPos) ck.definirPref(c.ckPos.newValue); }); } catch (e) {}
  let tema = "suporte";

  function tick() {
    try {
      const tel = valorApos(ROTULO_CEL, (v) => ehNumero(v));
      const nome = valorApos(ROTULO_NOME, naoVazio);
      const temPainel = /Dados de contato/i.test((document.body && document.body.innerText) || "");
      chrome.storage.local.get(["ckCor", "ckPos"], (s) => { tema = (s && s.ckCor) || "suporte"; if (s && s.ckPos) ck.definirPref(s.ckPos); });
      if (!tel && !temPainel) { ck.render(document, null, tema); return; } // fora de uma conversa: esconde
      const fmt = tel ? formatar(tel) : "";
      ck.render(document, [{ t: "Celular", ok: !!tel, v: tel ? fmt : "não achei na tela" }], tema);
      if (!tel) return;
      const agora = Date.now();
      chrome.storage.local.set({ huggy: { tel: fmt, nome, t: agora } }); // regrava para manter o horário atual
      // lista das conversas vistas nas últimas horas (nome + número), para o MK escolher a do cliente certo
      chrome.storage.local.get(["huggyLista"], (s) => {
        let l = Array.isArray(s && s.huggyLista) ? s.huggyLista : [];
        l = l.filter((x) => x && x.tel !== fmt && agora - x.t < 6 * 60 * 60 * 1000);
        l.unshift({ tel: fmt, nome, t: agora });
        chrome.storage.local.set({ huggyLista: l.slice(0, 30) });
      });
    } catch (e) { /* extensão recarregada ou página ainda montando */ }
  }
  setInterval(tick, 2000);
  tick();
})();
