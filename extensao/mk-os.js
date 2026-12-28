// Última O.S. válida do cliente, para a parte "HISTÓRICO" do texto. Usado pelo mk-main.js.
// Só leitura: abre a "Visualização de O.S.", copia o Serviço Prestado e a data do
// fechamento técnico (aba Encerramento) e fecha.
(function (raiz) {
  "use strict";
  const FORM_OS = "464569526"; // formulário "Visualização de O.S." do MK
  const CAMPO_SERVICO = "WFRInput834983"; // "Serviço Prestado", na aba Encerramento
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const dia = (s) => {
    const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || ""));
    return m ? new Date(+m[3], m[2] - 1, +m[1]) : null;
  };
  const momento = (s) => {
    const m = /(\d{2})\/(\d{2})\/(\d{4})\D*(\d{2})?:?(\d{2})?:?(\d{2})?/.exec(String(s || ""));
    return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime() : 0;
  };

  // A mais nova que esteja encerrada (Fim = Sim) e seja dos últimos 3 meses ou CLIENTE INSATISFEITO.
  function escolherOS(linhas, hoje = new Date()) {
    const limite = new Date(hoje.getFullYear(), hoje.getMonth() - 3, hoje.getDate());
    return [...linhas]
      .sort((a, b) => momento(b.abertura) - momento(a.abertura))
      .find((l) => /^\s*sim\s*$/i.test(l.fim) && (dia(l.abertura) >= limite || /cliente\s+insatisfeito/i.test(l.tipo))) || null;
  }

  // Os códigos internos das colunas de data mudam a cada sessão: acha pelo título.
  function linhasDaGrade(g) {
    const col = (re) => g.config.columns.find((c) => re.test((c.header && c.header[0] && c.header[0].text) || ""));
    const codigo = col(/^C[óo]digo$/i), abertura = col(/^Data\/Hora$/i), tipo = col(/Tipo de O\.S/i), fim = col(/^Fim$/i);
    if (!codigo || !abertura || !tipo || !fim) return [];
    return g.serialize().map((r) => {
      const v = (c) => String((g.getText && r.id != null ? g.getText(r.id, c.id) : r[c.id]) ?? "").trim();
      return { id: r.id, codigo: v(codigo), abertura: v(abertura), tipo: v(tipo), fim: v(fim) };
    });
  }

  const limparTexto = (t) => String(t || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n");

  // O formulário do técnico é longo: quando há uma destas seções, só ela interessa (a primeira da lista vence).
  const SECOES = [/^relato do cliente\s*(:|$)/i, /^detalhes adicionais sobre o atendimento\s*(:|$)/i];
  const maiusculas = (l) => l === l.toUpperCase() && /\p{Lu}/u.test(l);
  // A seção vai até a próxima pergunta (linha em maiúsculas terminada em ":" ou "?") ou o próximo título.
  const ehPergunta = (l) => /[:?]$/.test(l) && l.length >= 8 && maiusculas(l);
  const ehSeparador = (l) => /^[-=_]{4,}$/.test(l);
  function fimDaSecao(linhas) {
    const i = linhas.findIndex((l) => ehPergunta(l) || ehSeparador(l) || /^--.*--$/.test(l));
    if (i < 0) return linhas.length;
    // título sublinhado ("INDICAÇÃO" + "-----"): o título também já é da próxima seção
    return ehSeparador(linhas[i]) && i > 0 && maiusculas(linhas[i - 1]) ? i - 1 : i;
  }
  function parteRelevante(texto) {
    const linhas = limparTexto(texto).split("\n");
    for (const secao of SECOES) {
      const inicio = linhas.findIndex((l) => secao.test(l));
      if (inicio < 0) continue;
      const resto = linhas.slice(inicio + 1);
      const naMesmaLinha = linhas[inicio].replace(secao, "").replace(/^\s*:?\s*/, "");
      const parte = [naMesmaLinha, ...resto.slice(0, fimDaSecao(resto))].filter(Boolean).join("\n");
      if (parte) return parte;
    }
    return linhas.join("\n");
  }

  // "Data/Hora fechamento técnico" não tem id: é o único campo da tela com data e hora.
  // Havendo nenhum ou mais de um, devolve vazio em vez de arriscar uma data errada.
  function dataDoFechamento(documento) {
    const datas = [...documento.querySelectorAll("input")]
      .map((i) => /^\s*(\d{2}\/\d{2}\/\d{4}) \d{2}:\d{2}(:\d{2})?\s*$/.exec(i.value || ""))
      .filter(Boolean);
    return datas.length === 1 ? datas[0][1] : "";
  }

  function frames(w, acc = []) {
    acc.push(w);
    for (let i = 0; i < w.frames.length; i++) {
      try { void w.frames[i].document; frames(w.frames[i], acc); } catch (e) { /* outro domínio */ }
    }
    return acc;
  }
  function janelaDaOS(topo, codigo) {
    for (const w of frames(topo)) {
      const j = w.document.getElementById("WFRIframeForm" + FORM_OS);
      const f = j && j.querySelector("iframe");
      if (f && new RegExp("codos=" + codigo + "(\\D|$)").test(f.getAttribute("src") || "")) return j;
    }
    return null;
  }

  // Faz o mesmo que o clique duplo na linha, espera o texto carregar e fecha a janela.
  async function lerEncerramento(topo, janelaDaGrade, grade, linha, espera = 250, tentativas = 48) {
    const fluxo = janelaDaGrade.getURLParam("aoClicar");
    if (!fluxo) throw new Error("lista de O.S. sem ação de abrir");
    janelaDaGrade.callFlow(fluxo, ["DBLCLICK", [grade.getItem(linha.id)]]);
    let janela = null;
    try {
      for (let i = 0; i < tentativas; i++) {
        await sleep(espera);
        janela = janelaDaOS(topo, linha.codigo);
        if (!janela) continue;
        for (const w of frames(janela.querySelector("iframe").contentWindow)) {
          const campo = w.document.getElementById(CAMPO_SERVICO);
          if (campo && w.document.readyState === "complete") {
            await sleep(espera * 2); // o valor é preenchido logo depois da tela montar
            return { texto: parteRelevante(campo.value), data: dataDoFechamento(w.document) };
          }
        }
      }
      throw new Error("a O.S. não abriu a tempo");
    } finally {
      const fechar = janela && janela.querySelector(".OptionClose");
      if (fechar) fechar.click();
    }
  }

  raiz.EteccMkOS = { escolherOS, linhasDaGrade, limparTexto, parteRelevante, lerEncerramento };
  if (typeof module !== "undefined") module.exports = raiz.EteccMkOS;
})(typeof window !== "undefined" ? window : globalThis);
