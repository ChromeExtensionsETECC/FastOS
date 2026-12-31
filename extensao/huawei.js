// Roteadores Huawei (AX2 / AX3 / WS): botão "Apagar todos" na lista "Dispositivos off-line".
// Usa as lixeiras da própria tela, uma por vez, porque o roteador apaga na hora, sem confirmar.
(function (raiz) {
  "use strict";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const MAC = /(?:[0-9A-F]{2}:){5}[0-9A-F]{2}/i;

  // Só a lista off-line tem lixeira.
  function offline(doc) {
    return [...doc.querySelectorAll(".ic-del")].map((lixeira) => {
      const linha = lixeira.closest(".deviceDesc");
      const mac = MAC.exec((linha && linha.textContent) || "");
      return { lixeira, mac: mac ? mac[0] : "" };
    }).filter((a) => a.mac);
  }

  // Apaga os aparelhos que estavam na lista no momento do clique. Para no primeiro que não sair.
  async function apagarTodos(doc, { espera = 250, tentativas = 40, aoProgresso } = {}) {
    const alvos = offline(doc).map((a) => a.mac);
    let apagados = 0;
    for (const mac of alvos) {
      const atual = offline(doc).find((a) => a.mac === mac);
      if (!atual) continue; // voltou a conectar
      atual.lixeira.click();
      let saiu = false;
      for (let i = 0; i < tentativas && !saiu; i++) {
        await sleep(espera);
        const lista = offline(doc);
        // lista vazia com mais de um por apagar = a tela mudou, não é sinal de sucesso
        if (!lista.length && alvos.length - apagados > 1) break;
        saiu = !lista.some((a) => a.mac === mac);
      }
      if (!saiu) return { apagados, total: alvos.length, parou: true };
      apagados++;
      if (aoProgresso) aoProgresso(apagados, alvos.length);
    }
    return { apagados, total: alvos.length, parou: false };
  }

  if (typeof module !== "undefined") module.exports = { offline, apagarTodos };
  const doc = raiz.document;
  if (!doc) return;
  // O roteador só escreve o título depois de montar a tela: confere a cada volta, não no carregamento.
  // O manifest limita a /html/index.html (em qualquer IP); o modelo no título decide o resto.
  const roteador = () => /HUAWEI WiFi (AX2|AX3|WS\d+)/i.test(doc.title);

  let botao = null; // só entra na página quando há o que apagar
  function criarBotao() {
    botao = doc.createElement("button");
    botao.type = "button";
    botao.style.cssText = "position:fixed;right:24px;bottom:24px;z-index:99999;display:none;padding:12px 20px;border:0;" +
      "border-radius:8px;background:#e4002b;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)";
    doc.documentElement.appendChild(botao); // fora do que o roteador remonta
    botao.addEventListener("click", aoClicar);
  }

  let confirmarAte = 0, ocupado = false, avisoAte = 0;
  function atualizar() {
    if (ocupado || Date.now() < avisoAte) return;
    const n = roteador() ? offline(doc).length : 0;
    if (!botao) { if (!n) return; criarBotao(); }
    botao.style.display = n ? "block" : "none";
    botao.textContent = Date.now() < confirmarAte ? `Confirmar: apagar ${n} aparelho(s)` : `Apagar todos (${n})`;
  }
  async function aoClicar(ev) {
    if (ocupado || ev.detail > 1) return; // duplo clique não vale como confirmação
    if (Date.now() >= confirmarAte) {
      confirmarAte = Date.now() + 5000;
      avisoAte = 0;
      return atualizar();
    }
    ocupado = true;
    confirmarAte = 0;
    botao.textContent = "Apagando…";
    const r = await apagarTodos(doc, { aoProgresso: (n, total) => { botao.textContent = `Apagando ${n} de ${total}…`; } });
    botao.textContent = r.parou ? `Parou: ${r.apagados} de ${r.total} apagados` : `${r.apagados} apagado(s)`;
    botao.style.display = "block";
    avisoAte = Date.now() + 4000;
    ocupado = false;
  }
  setInterval(atualizar, 700);
})(typeof window !== "undefined" ? window : globalThis);
