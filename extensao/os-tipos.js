// Tipos de O.S. além da Geral: campos, validação e texto. Os textos são os mesmos do Service Desk
// (pages/MudEndereco, MudComodo, PontoAdicional e ReparoTV); mudou lá, mude aqui.
(function (raiz) {
  "use strict";
  const SIMNAO = ["Sim", "Não"];
  const EQUIP = ["Comodato", "Compra", "Smart-Pré"];
  const PERIODOS = ["Comercial", "Primeira do dia", "Manhã", "Tarde", "Última do dia", "Após"];
  const PERIODOS_REPARO = ["Horário Comercial", "Primeira do dia", "Manhã (9 às 12h30)", "Tarde (13 às 17h30)", "Última do dia", "Após"];
  const MOTIVOS = ["Cliente antigo", "Primeira isenção", "Ameaçou cancelamento", "Autorizado diretoria", "Outro"];
  const MOTIVOS_PONTO = [...MOTIVOS.slice(0, -1), "Upgrade", "Outro"];

  // ---------- campos ----------
  // o: opções; p: padrão; r: obrigatório (padrão sim); se: só aparece/vale quando a condição é verdadeira
  const c = (k, rotulo, tipo = "texto", extra = {}) => ({ k, rotulo, tipo, r: true, p: "", ...extra });
  const botoes = (k, rotulo, o, extra) => c(k, rotulo, "botoes", { o, ...extra });
  const lista = (k, rotulo, o, extra) => c(k, rotulo, "lista", { o, ...extra });
  const opcional = (k, rotulo, tipo, extra) => c(k, rotulo, tipo, { r: false, ...extra });

  const OBS = opcional("observacao", "Observação em destaque", "area");
  const quando = (periodos) => [
    c("dataAgendamento", "Data de agendamento", "data"),
    lista("periodo", "Período", periodos),
    c("horarioApos", "Horário", "texto", { norma: "horario", se: (d) => d.periodo === "Após" }),
  ];
  // contato, "cliente desde", endereço, Maps e histórico não são perguntados: vêm do MK ao gerar (ver completar)
  const contato = botoes("conseguiuContato", "Conseguiu contato?", SIMNAO);
  const excecao = (k, rotulo) => [
    botoes(k, rotulo, SIMNAO, { p: "Não" }),
    c("nomeAutorizou", "Quem autorizou", "texto", { se: (d) => d[k] === "Sim" }),
  ];
  const motivo = (k, o, se) => [
    lista(k, "Motivo da isenção", o, { se }),
    c(k + "Outro", "Qual o motivo?", "texto", { se: (d) => se(d) && d[k] === "Outro" }),
  ];

  const TIPOS = {
    ponto_adicional: {
      nome: "Ponto adicional",
      campos: [OBS, ...quando(PERIODOS), c("solicitacao", "Solicitação", "area"), contato,
        lista("planoAtual", "Plano atual", ["10Mbps", "100Mbps", "600Mbps", "800Mbps", "1000 Mbps"]),
        botoes("roteadorPrincipal", "Roteador", EQUIP), botoes("onuPrincipal", "ONU", EQUIP),
        botoes("upgrade", "Upgrade?", SIMNAO, { p: "Não" }),
        botoes("necessarioRoteador", "Necessita roteador?", SIMNAO, { p: "Não" }),
        lista("tipoRoteador", "Tipo do roteador", ["Comodato", "Compra"], { se: (d) => d.necessarioRoteador === "Sim" }),
        botoes("gerarCusto", "Gerar custo?", SIMNAO, { p: "Não" }),
        botoes("cienteCusto", "Cliente ciente do custo", SIMNAO, { se: (d) => d.gerarCusto === "Sim" }),
        c("valorCusto", "Valor (R$)", "texto", { dica: "0,00", se: (d) => d.gerarCusto === "Sim" }),
        opcional("custoPorMetro", "Cobrado por metro", "check", { p: false, se: (d) => d.gerarCusto === "Sim" }),
        c("vencimentoCusto", "Vencimento", "data", { se: (d) => d.gerarCusto === "Sim" }),
        ...motivo("motivoIsencao", MOTIVOS_PONTO, (d) => d.gerarCusto !== "Sim"),
        botoes("avaliacaoTecnica", "Avaliação técnica feita?", SIMNAO, { p: "Não" }),
        c("baixaAvaliacao", "Baixa da avaliação", "area", { se: (d) => d.avaliacaoTecnica === "Sim" }),
        ...excecao("authExcecao", "Autorização por exceção?")],
    },
    mud_endereco: {
      nome: "Mudança de endereço",
      campos: [OBS, botoes("podeAdiantar", "Pode adiantar?", SIMNAO), ...quando(PERIODOS),
        botoes("adicionarObs", "Adicionar observação do cliente?", SIMNAO, { p: "Não" }),
        c("observacaoCliente", "Observação do cliente", "area", { se: (d) => d.adicionarObs === "Sim" }),
        contato,
        c("novoEndereco", "Novo endereço"), c("refNovoEndereco", "Referência"),
        lista("comprovante", "Comprovante de endereço", ["Anexado", "Não Enviado", "Não Possui"]),
        botoes("pontoAdicional", "Cliente tem ponto adicional?", SIMNAO),
        botoes("tipoEquipamento", "Cliente é", EQUIP, { se: (d) => d.pontoAdicional === "Sim" }),
        lista("eteccResolve", "Cliente aceitou serviço de mudança?", ["Aceitou", "Não aceitou", "Já se mudou", "Contratou outro serviço", "Não oferecido"]),
        ...excecao("authExcecao", "Autorização por exceção (Torre)?")],
      // custo da segunda O.S. (só com ponto adicional; não impede copiar a de mudança)
      ponto: [
        botoes("paIsento", "O ponto adicional será isento", SIMNAO),
        ...motivo("paMotivo", ["Primeira mudança de endereço", ...MOTIVOS_PONTO], (d) => d.paIsento === "Sim"),
        c("paValor", "Valor (R$)", "texto", { dica: "3,00", se: (d) => d.paIsento === "Não" }),
        opcional("paPorMetro", "Por metro de cabo", "check", { p: true, se: (d) => d.paIsento === "Não" }),
        botoes("paCiente", "Cliente ciente do custo", SIMNAO, { se: (d) => d.paIsento === "Não" }),
      ],
    },
    mud_comodo: {
      nome: "Mudança de cômodo",
      campos: [OBS, ...quando(PERIODOS), botoes("roteador", "Roteador", EQUIP), botoes("onu", "ONU", EQUIP), contato,
        c("solicitacao", "Solicitação", "area", { dica: "Cômodo de origem e de destino" }),
        botoes("isentoCusto", "Isento de custo?", SIMNAO, { p: "Não" }),
        ...motivo("motivoIsencao", MOTIVOS, (d) => d.isentoCusto === "Sim"),
        botoes("cienteCusto", "Cliente ciente da possibilidade de custo?", SIMNAO, { se: (d) => d.isentoCusto !== "Sim" }),
        ...excecao("authExcecao", "Autorização por exceção (Torre)?")],
    },
    reparo_tv: {
      nome: "Reparo de TV",
      campos: [OBS, ...quando(PERIODOS_REPARO), contato,
        c("descricao", "Descrição do problema", "area"),
        botoes("equipamentoTV", "Estrutura", ["Coaxial", "Mini Node"], { p: "Coaxial" }),
        c("sinalFibra", "Sinal da fibra", "texto", { dica: "-XX dBm", se: (d) => d.equipamentoTV === "Mini Node" }),
        lista("dispositivoTV", "Dispositivo", ["Decodificador Gospell", "Conversor Externo", "Cabo direto na TV"]),
        botoes("sintoniaRealizada", "Sintonia realizada?", SIMNAO, { p: "Não" }),
        ...excecao("authException", "Autorização por exceção?")],
    },
  };

  // ---------- formatos ----------
  const txt = (v) => String(v == null ? "" : v).trim();
  const dois = (n) => String(n).padStart(2, "0");
  const data = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(txt(v)); return m ? `${m[3]}/${m[2]}/${m[1]}` : txt(v); };
  function clienteDesde(v) {
    const t = txt(v), mes = (m) => m >= 1 && m <= 12;
    let m;
    if ((m = t.match(/^(\d{2})(\d{4})$/))) return mes(+m[1]) ? `${m[1]}/${m[2]}` : t;
    if ((m = t.match(/^(\d{1,2})[/\-. ](\d{4})$/))) return mes(+m[1]) ? `${dois(m[1])}/${m[2]}` : t;
    if ((m = t.match(/^(\d{1,2})[/\-. ](\d{2})$/))) return mes(+m[1]) ? `${dois(m[1])}/20${m[2]}` : t;
    if ((m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/))) return `${dois(m[1])}/${dois(m[2])}/${m[3]}`;
    return t;
  }
  function horario(v) {
    const t = txt(v).toLowerCase();
    const m = t.match(/^(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?$/) || t.match(/^(\d{1,2})(\d{2})$/) || t.match(/^(\d{1,2})$/);
    if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return txt(v);
    return `${dois(m[1])}:${dois(m[2] || "0")}`;
  }

  // ---------- validação ----------
  const todos = (tipo) => TIPOS[tipo].campos.concat(TIPOS[tipo].ponto || []);
  const dadosIniciais = (tipo) => Object.fromEntries(todos(tipo).map((f) => [f.k, f.p]));
  const faltandoEm = (campos, d) => campos.filter((f) => f.r && (!f.se || f.se(d)) && !txt(d[f.k])).map((f) => f.rotulo);
  const faltando = (tipo, d, atendente) => faltandoEm(TIPOS[tipo].campos, d).concat(txt(atendente) ? [] : ["Atendente"]);
  const faltandoPonto = (d) => faltandoEm(TIPOS.mud_endereco.ponto, d);

  // ---------- textos ----------
  const observacao = (d) => (txt(d.observacao) ? `!!! OBSERVAÇÃO !!!\n${txt(d.observacao)}\n!!!!!!!!!!!!!!!!!!\n\n` : "");
  const periodo = (d, abre = " (", fecha = ")") => (d.periodo === "Após" ? `Após${abre}${horario(d.horarioApos)}${fecha}` : d.periodo);
  const mapsTxt = (d) => txt(d.locMaps);
  const isencao = (d, k) => (d[k] === "Outro" ? txt(d[k + "Outro"]) : d[k]);
  const autorizado = (d, k, prefixo) => d[k] + (d[k] === "Sim" ? ` (${prefixo}: ${txt(d.nomeAutorizou)})` : "");

  const TEXTOS = {
    mud_comodo: (d, atendente) => `=== O.S MUDANÇA DE CÔMODO ===
Data: ${data(d.dataAgendamento)}
Período: ${periodo(d)}

=== INFORMAÇÕES DO CLIENTE ===
Roteador: ${d.roteador}
ONU: ${d.onu}
Contato: ${txt(d.contato)} (Conseguiu contato: ${d.conseguiuContato})
Cliente desde: ${clienteDesde(d.clienteDesde)}
Link do Maps: ${mapsTxt(d)}

=== DETALHES O.S ===
Solicitação: ${txt(d.solicitacao)}

=== CUSTO ===
${d.isentoCusto === "Sim" ? `ISENTO (Motivo: ${isencao(d, "motivoIsencao")})` : `Cliente ciente da possibilidade de custo? ${d.cienteCusto}`}

=== AUTORIZAÇÃO / ATENDENTE ===
Exceção (Torre)? ${autorizado(d, "authExcecao", "Autorizado por")}
Atendente: ${atendente}`,

    mud_endereco: (d, atendente) => `=== O.S MUDANÇA DE ENDEREÇO ===
Solicitação: MUDANÇA DE ENDEREÇO
Pode adiantar? ${d.podeAdiantar}
Data: ${data(d.dataAgendamento)}
Período: ${periodo(d)}
Taxa: ISENTO${d.adicionarObs === "Sim" && txt(d.observacaoCliente) ? `\nObservação: ${txt(d.observacaoCliente)}` : ""}

=== CLIENTE ===
Cliente desde: ${clienteDesde(d.clienteDesde)}
Tel: ${txt(d.contato)} (Conseguiu contato: ${d.conseguiuContato})

=== ENDEREÇOS ===
Atual: ${txt(d.enderecoAtual)}
Novo: ${txt(d.novoEndereco)}
Ref: ${txt(d.refNovoEndereco)}

=== DOCUMENTAÇÃO & DETALHES ===
Comprovante: ${d.comprovante}
Ponto Adicional? ${d.pontoAdicional}
ETECC Resolve (Mudança): ${d.eteccResolve}

=== AUTORIZAÇÃO / ATENDENTE ===
Exceção? ${autorizado(d, "authExcecao", "Autorizado por")}
Atendente: ${atendente}`,

    ponto_adicional: (d, atendente) => {
      const roteador = `Necessita Roteador? ${d.necessarioRoteador}` + (d.necessarioRoteador === "Sim" ? `\nTipo Roteador: ${d.tipoRoteador}` : "");
      const custo = d.gerarCusto === "Sim"
        ? `GERAR CUSTO: Sim\n   - Cliente Ciente: ${d.cienteCusto}\n   - Valor: R$ ${txt(d.valorCusto)} ${d.custoPorMetro ? "(Cobrado por metro)" : ""}\n   - Vencimento: ${data(d.vencimentoCusto)}`
        : `GERAR CUSTO: Não (Isento - Motivo: ${isencao(d, "motivoIsencao")})`;
      const avaliacao = `Avaliação Técnica Feita? ${d.avaliacaoTecnica}` + (d.avaliacaoTecnica === "Sim" ? `\n   - Baixa: ${txt(d.baixaAvaliacao)}` : "");
      return `=== O.S PONTO ADICIONAL ===
Data: ${data(d.dataAgendamento)}
Período: ${periodo(d)}
Solicitação: ${txt(d.solicitacao)}

=== INFORMAÇÕES DO CLIENTE ===
Contato: ${txt(d.contato)} (Conseguiu contato: ${d.conseguiuContato})
Plano Atual: ${d.planoAtual}
Roteador: ${d.roteadorPrincipal}
ONU: ${d.onuPrincipal}
Cliente desde: ${clienteDesde(d.clienteDesde) || "Não informado"}
Link do Maps: ${mapsTxt(d)}

=== INFORMAÇÕES DA O.S ===
Upgrade? ${d.upgrade}
${roteador}
${custo}

=== AVALIAÇÃO TÉCNICA ===
${avaliacao}

=== AUTORIZAÇÃO / ATENDENTE ===
Autorização por Exceção: ${autorizado(d, "authExcecao", "Por")}
Atendente: ${atendente}`;
    },

    reparo_tv: (d, atendente) => {
      const equipamento = d.equipamentoTV + (d.equipamentoTV === "Mini Node" ? `\nSinal da Fibra: ${txt(d.sinalFibra)}` : "");
      const recente = `Recente Suporte/OS: ${txt(d.recentOS)}` + (d.recentOS === "Sim"
        ? `\n   - Tipo: ${txt(d.tipoOSRecente)}\n   - Data: ${data(d.dataOSRecente)}\n   - Encerramento: ${txt(d.encerramentoOSRecente)}` : "");
      return `=== AGENDAMENTO ===
DATA: ${data(d.dataAgendamento)}
PERÍODO: ${periodo(d, ": ", "")}

=== INFORMAÇÕES DO CLIENTE ===
Contato: ${txt(d.contato)} (Conseguiu contato: ${d.conseguiuContato})
Cliente desde: ${clienteDesde(d.clienteDesde)}
Link do Maps: ${mapsTxt(d)}

=== DETALHES DO REPARO ===
Descrição do Problema: ${txt(d.descricao)}

Equipamento: ${equipamento}
Dispositivo: ${d.dispositivoTV}
Sintonia Realizada? ${d.sintoniaRealizada}

=== HISTÓRICO ===
${recente}

=== ATENDIMENTO ===
Atendente: ${atendente}
Autorização por Exceção: ${autorizado(d, "authException", "Autorizado por")}`;
    },
  };
  const montar = (tipo, d, atendente) => (observacao(d) + TEXTOS[tipo](d, txt(atendente))).trim();

  // Segunda O.S. da mudança de endereço, já preenchida
  function montarPonto(d, atendente) {
    const custo = d.paIsento === "Sim"
      ? `GERAR CUSTO: Não (Isento - Motivo: ${isencao(d, "paMotivo")})`
      : `GERAR CUSTO: Sim\n   - Cliente Ciente: ${d.paCiente}\n   - Valor: R$ ${txt(d.paValor)}${d.paPorMetro ? " por metro de cabo" : ""}`;
    return (observacao(d) + `=== O.S PONTO ADICIONAL ===
Data: ${data(d.dataAgendamento)}
Período: ${periodo(d)}
Solicitação: Ponto adicional a ser avaliado/instalado no novo endereço (mudança de endereço): ${txt(d.novoEndereco)} - Ref: ${txt(d.refNovoEndereco)}

=== INFORMAÇÕES DO CLIENTE ===
Contato: ${txt(d.contato)} (Conseguiu contato: ${d.conseguiuContato})
Roteador: ${d.tipoEquipamento}
ONU: ${d.tipoEquipamento}
Cliente desde: ${clienteDesde(d.clienteDesde)}

=== CUSTO ===
${custo}

=== AUTORIZAÇÃO / ATENDENTE ===
Autorização por Exceção: ${autorizado(d, "authExcecao", "Por")}
Atendente: ${txt(atendente)}`).trim();
  }

  // ---------- dados do cliente, lidos no MK na hora de gerar ----------
  const AUTO = {
    ponto_adicional: ["contato", "clienteDesde", "locMaps"],
    mud_endereco: ["contato", "clienteDesde", "enderecoAtual"],
    mud_comodo: ["contato", "clienteDesde", "locMaps"],
    reparo_tv: ["contato", "clienteDesde", "locMaps", "recentOS"],
  };
  const NOMES = { contato: "Contato", clienteDesde: "Cliente desde", locMaps: "Link do Maps", enderecoAtual: "Endereço atual", recentOS: "Histórico (suporte/O.S. recente)" };
  // geral = texto da O.S. Geral lida no MK ("" se não deu para ler); endereco = endereço do cadastro
  function completar(tipo, d, geral, endereco) {
    const linha = (rotulo) => txt((new RegExp("^" + rotulo + ":[ \\t]*(.*)$", "m").exec(geral) || [])[1]);
    const achados = {
      contato: linha("Contato"), clienteDesde: linha("Cliente desde"), locMaps: linha("Link do Maps"), enderecoAtual: txt(endereco),
      recentOS: SIMNAO.find((o) => o === linha("Recente Suporte/OS")) || "",
    };
    const dados = { ...d };
    for (const k of AUTO[tipo]) dados[k] = achados[k]; // sempre do atendimento atual, nunca sobra do cliente anterior
    if (AUTO[tipo].includes("recentOS")) {
      dados.tipoOSRecente = linha("Tipo");
      dados.dataOSRecente = linha("Data");
      dados.encerramentoOSRecente = txt((/^Encerramento:[ \t]*([\s\S]*?)(?=\n\n===|$(?![\s\S]))/m.exec(geral) || [])[1]);
    }
    return { dados, vazios: AUTO[tipo].filter((k) => !dados[k]).map((k) => NOMES[k]) };
  }

  raiz.OsTipos = { TIPOS, dadosIniciais, faltando, faltandoPonto, montar, montarPonto, completar, clienteDesde, horario };
  if (typeof module !== "undefined") module.exports = raiz.OsTipos;
})(typeof window !== "undefined" ? window : globalThis);
