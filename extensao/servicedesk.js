// Content script (mundo isolado) para o Service Desk.
// Lê o último atendimento guardado pelo mk-bridge.js e entrega à página do Service Desk via postMessage.
(function () {
  const enviar = () => {
    try {
      chrome.storage.local.get(["servicedesk", "servicedeskClientes"], (s) => {
        const d = s && s.servicedesk;
        if (!d) return;
        window.postMessage({ source: "fastos", type: "dados", payload: { atual: d, clientes: s.servicedeskClientes || {} } }, window.location.origin);
      });
    } catch (e) { /* extensão recarregada */ }
  };
  window.addEventListener("message", (ev) => {
    if (ev.source !== window) return;
    const m = ev.data;
    if (m && m.source === "servicedesk" && m.type === "pedir") enviar();
    if (m && m.source === "servicedesk" && m.type === "resolver" && typeof m.url === "string") {
      try {
        chrome.runtime.sendMessage({ type: "resolverMaps", url: m.url }, (r) => {
          void chrome.runtime.lastError;
          window.postMessage({ source: "fastos", type: "resolvido", id: m.id, url: r && r.ok ? r.url : "" }, window.location.origin);
        });
      } catch (e) {}
    }
  });
  enviar();
})();
