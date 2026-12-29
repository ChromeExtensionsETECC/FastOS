// Resolve links curtos do Maps (maps.app.goo.gl) para o link final, que traz as coordenadas.
// Usado pela miniatura do popup e do Service Desk (o navegador não deixa páginas seguirem esse redirecionamento).
chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  if (!msg || msg.type !== "resolverMaps" || !/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(msg.url || "")) return false;
  fetch(msg.url, { redirect: "follow" })
    .then((r) => send({ ok: true, url: r.url }))
    .catch(() => send({ ok: false }));
  return true; // resposta assíncrona
});
