// Consulta o cadastro do cliente na API do próprio MK (só GET). Usado pelo mk-main.js.
// O que não vier daqui continua sendo lido na tela.
(function (raiz) {
  "use strict";
  const semAcento = (s) =>
    String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const texto = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const RE_LINK = /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps)[^\s]*/i;

  function telefone(p) {
    for (const campo of ["celular", "fone01", "fone02", "telefoneResidencial", "telefoneComercial"]) {
      let n = texto(p[campo]).replace(/\D/g, "");
      if (n.length > 11 && n.startsWith("55")) n = n.slice(2);
      if (n.length === 10 || n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}`;
    }
    return "";
  }
  function data(v) {
    const t = texto(v);
    const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    return (t.match(/^\d{2}\/\d{2}\/\d{4}/) || [""])[0];
  }
  // só aceita um ponto que caia no Brasil (cadastro sem coordenada vem vazio ou zerado)
  function coordenada(p) {
    const lat = parseFloat(String(p.latitude ?? "").replace(",", "."));
    const lng = parseFloat(String(p.longitude ?? "").replace(",", "."));
    return lat > -34 && lat < 6 && lng > -74 && lng < -34 ? { lat, lng } : null;
  }

  async function consultarCliente(nomeMk, chave, buscar = (u, o) => fetch(u, o)) {
    const nome = texto(nomeMk).replace(/^\d+\s*-\s*/, "");
    const nada = (aviso) => ({ aviso, t: Date.now() });
    if (nome.length < 3) return nada("nome do cliente não lido");
    if (!chave) return nada("sem acesso ainda; dê F5 no MK");
    try {
      const q = new URLSearchParams({ search: nome, limit: "50", orderBy: "nome_razaosocial_asc", sys: "MK0" });
      const r = await buscar("/workspace-api/api/v1/customer?" + q, {
        method: "GET", credentials: "same-origin", headers: { Accept: "application/json", Authorization: chave },
      });
      if (r.status === 401 || r.status === 403) return nada("o MK recusou o acesso; dê F5");
      if (!r.ok) return nada("não consegui consultar (HTTP " + r.status + ")");
      const lista = (await r.json()).data || [];
      const achados = lista.filter((p) =>
        Object.keys(p).some((k) => /nome|razao/i.test(k) && semAcento(p[k]) === semAcento(nome)));
      if (achados.length !== 1) return nada(achados.length ? `${achados.length} cadastros com esse nome` : "cadastro não encontrado pelo nome");

      const p = achados[0];
      const logradouro = texto(p.logradouro), bairro = texto(p.bairro), cidade = texto(p.cidade);
      const numero = texto(p.numero) || texto(p.numeroEndereco);
      const complemento = texto(p.complementoendereco);
      const temEndereco = !!(logradouro && cidade);
      return {
        aviso: "", t: Date.now(),
        telefone: telefone(p),
        clienteDesde: data(p.datacadastro),
        // mesmos formatos da leitura de tela: o primeiro é o que a escala de técnicos entende
        rota: temEndereco ? texto(`${logradouro} número ${numero || "S/N"} ${complemento.replace(new RegExp(RE_LINK.source, "ig"), " ")} ${bairro} - ${cidade}`) : "",
        maps: temEndereco ? [logradouro + (numero ? ", " + numero : ""), bairro, cidade].filter(Boolean).join(", ") : "",
        link: (complemento.match(RE_LINK) || [""])[0],
        coord: coordenada(p),
      };
    } catch (e) {
      return nada("não consegui consultar");
    }
  }

  raiz.EteccMkApi = { consultarCliente };
  if (typeof module !== "undefined") module.exports = raiz.EteccMkApi;
})(typeof window !== "undefined" ? window : globalThis);
