// Mundo isolado, só no frame principal: liga o popup da extensão ao mk-main.js (mundo da página).
if (window === window.top) {
  let ultimoClienteDaAba = "";
  // Dados do atendimento para o Service Desk: guardados POR CLIENTE (vários atendimentos/abas do MK)
  // e o "atual" = o do MK que estava na frente por último.
  // Sinal direto do AutoISP: consulta quando o cliente do atendimento muda e renova a cada 5 min
  // (30 s se não veio sinal, por exemplo antes de fazer o login no AutoISP).
  let consultado = { chave: "", t: 0, resultado: null };
  const enviarApi = () => window.dispatchEvent(new CustomEvent("etecc-autoisp-api", { detail: JSON.stringify(consultado.resultado) }));
  window.addEventListener("etecc-sd", (ev) => {
    try {
      const d = JSON.parse(ev.detail);
      const nome = String(d.cliente || "").trim();
      const pppoe = String(d.pppoe || "").trim();
      if (!nome) return;
      const chave = nome + "|" + pppoe;
      const r = consultado.resultado;
      const validade = r && !(r.sinal || r.status) ? 30 * 1000 : 5 * 60 * 1000;
      if (chave === consultado.chave && Date.now() - consultado.t < validade) return enviarApi();
      consultado = { chave, t: Date.now(), resultado: chave === consultado.chave ? r : null };
      enviarApi(); // troca de conexão: descarta na hora o sinal da anterior
      const pedido = consultado;
      chrome.runtime.sendMessage({ type: "autoisp", nome, pppoe }, (resposta) => {
        if (chrome.runtime.lastError || pedido !== consultado) return; // o cliente já mudou
        consultado.resultado = resposta || null;
        enviarApi();
      });
    } catch (e) { /* extensão recarregada */ }
  });
  window.addEventListener("etecc-sd", (ev) => {
    try {
      const d = JSON.parse(ev.detail);
      if (!d || !(d.maps || d.endereco)) return;
      chrome.storage.local.get(["servicedeskClientes", "servicedesk"], (s) => {
        const mapa = s.servicedeskClientes || {};
        const k = String(d.cliente || "").trim().toUpperCase();
        if (k) mapa[k] = d;
        const chaves = Object.keys(mapa).sort((a, b) => (mapa[b].t || 0) - (mapa[a].t || 0));
        chaves.slice(15).forEach((x) => delete mapa[x]);
        const out = { servicedeskClientes: mapa };
        // "atual" = o cliente que o operador acabou de abrir/trocar nesta aba do MK (mesmo com o MK em segundo plano),
        // ou o que está sendo visto agora
        const trocou = k && k !== ultimoClienteDaAba;
        ultimoClienteDaAba = k;
        if (trocou || d.visivel || !s.servicedesk) out.servicedesk = d;
        chrome.storage.local.set(out);
      });
    } catch (e) {}
  });
  // Repassa à página o último sinal lido no AutoISP (para o checklist). Repete a cada 2 s
  // porque o mk-main.js só começa a escutar depois que a página termina de carregar.
  const enviarAutoisp = () => {
    try {
      chrome.storage.local.get(["autoisp"], (s) => {
        window.dispatchEvent(new CustomEvent("etecc-autoisp", { detail: JSON.stringify(s.autoisp || null) }));
      });
    } catch (e) { /* extensão recarregada */ }
  };
  setInterval(enviarAutoisp, 2000);
  enviarAutoisp();

  // Cor escolhida para o checklist (popup -> storage -> página)
  const enviarTema = () => {
    try {
      chrome.storage.local.get(["ckCor"], (s) => {
        window.dispatchEvent(new CustomEvent("etecc-tema", { detail: JSON.stringify(s.ckCor || "suporte") }));
      });
    } catch (e) { /* extensão recarregada */ }
  };
  setInterval(enviarTema, 1500);
  enviarTema();

  // Telefone lido no Huggy e posição/tamanho do checklist (compartilhados entre os sites)
  const enviarCompartilhados = () => {
    try {
      chrome.storage.local.get(["huggy", "huggyLista", "native", "ckPos", "rotulosRelato", "cfg"], (s) => {
        window.dispatchEvent(new CustomEvent("etecc-cfg", { detail: JSON.stringify(s.cfg || null) }));
        window.dispatchEvent(new CustomEvent("etecc-huggylista", { detail: JSON.stringify(s.huggyLista || []) }));
        window.dispatchEvent(new CustomEvent("etecc-rotulos", { detail: JSON.stringify(s.rotulosRelato || null) }));
        window.dispatchEvent(new CustomEvent("etecc-huggy", { detail: JSON.stringify(s.huggy || null) }));
        window.dispatchEvent(new CustomEvent("etecc-native", { detail: JSON.stringify(s.native || null) }));
        window.dispatchEvent(new CustomEvent("etecc-ckpos", { detail: JSON.stringify(s.ckPos || null) }));
      });
    } catch (e) { /* extensão recarregada */ }
  };
  setInterval(enviarCompartilhados, 1500);
  enviarCompartilhados();
  window.addEventListener("etecc-ckpos-set", (ev) => {
    try { chrome.storage.local.set({ ckPos: JSON.parse(ev.detail) }); } catch (e) {}
  });

  // Nome do atendente (campo do popup) -> usado para pré-preencher a abertura do atendimento
  const enviarAtendente = () => {
    try {
      chrome.storage.local.get(["atendente"], (s) => {
        window.dispatchEvent(new CustomEvent("etecc-atendente", { detail: JSON.stringify(s.atendente || "") }));
      });
    } catch (e) { /* extensão recarregada */ }
  };
  setInterval(enviarAtendente, 1500);
  enviarAtendente();

  // Técnico da região (para o checklist): o mk-main.js manda o endereço lido no atendimento;
  // aqui cruzamos com a escala do dia (e com os bairros vizinhos que você já escolheu) e devolvemos um resumo.
  let ENDERECO = "";
  window.addEventListener("etecc-endereco", (ev) => {
    try { ENDERECO = JSON.parse(ev.detail || '""') || ""; } catch (e) { ENDERECO = ""; }
  });
  let buscandoEscala = false;
  const tecnicoTick = () => {
    try {
      chrome.storage.local.get(["rota", "aliases", "rotaBuscadaEm"], async (s) => {
        let rota = s.rota;
        // renova a escala a cada 10 min (o popup também renova ao abrir)
        if ((!s.rotaBuscadaEm || Date.now() - s.rotaBuscadaEm > 10 * 60 * 1000) && !buscandoEscala && typeof RotaLib !== "undefined") {
          buscandoEscala = true;
          try {
            rota = await RotaLib.carregarEscala();
            chrome.storage.local.set({ rota, rotaBuscadaEm: Date.now() });
          } catch (e) {
            chrome.storage.local.set({ rotaBuscadaEm: Date.now() - 8 * 60 * 1000 }); // tenta de novo em ~2 min
          } finally { buscandoEscala = false; }
        }
        let out;
        if (!ENDERECO) out = { ok: false, linha: "endereço ainda não lido" };
        else if (!rota) out = { ok: false, linha: "escala indisponível" };
        else out = RotaLib.resumo(RotaLib.resolver(ENDERECO, rota, s.aliases || {}));
        window.dispatchEvent(new CustomEvent("etecc-tecnico", { detail: JSON.stringify(out) }));
      });
    } catch (e) { /* extensão recarregada */ }
  };
  setInterval(tecnicoTick, 2000);

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "gerar") return;
    const meus = new Set(); // várias janelas da extensão podem estar ligadas à mesma aba do MK
    const onResp = (ev) => {
      try { const r = JSON.parse(ev.detail); if (meus.has(r.id)) port.postMessage(r); } catch (e) {}
    };
    window.addEventListener("etecc-resp", onResp);
    port.onDisconnect.addListener(() => window.removeEventListener("etecc-resp", onResp));
    port.onMessage.addListener((msg) => {
      const id = Date.now() + Math.random();
      meus.add(id);
      const detail = JSON.stringify({ id, atendente: msg.atendente || "", autoisp: msg.autoisp || null });
      if (msg.type === "gerar") window.dispatchEvent(new CustomEvent("etecc-gerar", { detail }));
      if (msg.type === "estado") window.dispatchEvent(new CustomEvent("etecc-estado", { detail }));
    });
  });
}
