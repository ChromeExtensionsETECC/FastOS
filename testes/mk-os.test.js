// Uso: node --test testes/*.test.js   (dados fictícios)
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const { escolherOS, linhasDaGrade, limparTexto } = require("../extensao/mk-os.js");

const HOJE = new Date(2026, 11, 28);
const os = (codigo, abertura, fim = "Sim", tipo = "SEM ACESSO") => ({ codigo, abertura, fim, tipo });

test("pega a O.S. encerrada mais nova dentro de 3 meses, pulando a aberta", () => {
  const r = escolherOS([os(1, "01/10/2026 10:00:00"), os(3, "26/12/2026 17:33:41", "Não"), os(2, "20/11/2026 08:00:00")], HOJE);
  assert.strictEqual(r.codigo, 2);
});

test("o limite é de 3 meses exatos", () => {
  assert.strictEqual(escolherOS([os(1, "28/09/2026 00:00:00")], HOJE).codigo, 1);
  assert.strictEqual(escolherOS([os(1, "27/09/2026 23:59:00")], HOJE), null);
});

test("CLIENTE INSATISFEITO vale mesmo antiga, mas não se estiver aberta", () => {
  assert.strictEqual(escolherOS([os(1, "01/01/2025 10:00:00", "Sim", "Cliente Insatisfeito")], HOJE).codigo, 1);
  assert.strictEqual(escolherOS([os(1, "01/01/2025 10:00:00", "Não", "CLIENTE INSATISFEITO")], HOJE), null);
});

test("lê as colunas pelo nome, usando a primeira Data/Hora (abertura)", () => {
  const colunas = [["codigo", "Código"], ["a", "Data/Hora"], ["tipo", "Tipo de O.S."], ["encerrado", "Fim"], ["b", "Data/Hora"]];
  const grade = {
    config: { columns: colunas.map(([id, text]) => ({ id, header: [{ text }] })) },
    serialize: () => [{ id: 9, codigo: "5", a: "01/12/2026 10:00:00", tipo: "REPARO", encerrado: "Sim", b: "02/12/2026 11:00:00" }],
  };
  assert.deepStrictEqual(linhasDaGrade(grade), [{ id: 9, codigo: "5", abertura: "01/12/2026 10:00:00", tipo: "REPARO", fim: "Sim" }]);
});

test("tira as linhas em branco do texto do encerramento", () => {
  assert.strictEqual(limparTexto("Encerramento\r\n\r\n  PERGUNTA?  \n Sim \n\n"), "Encerramento\nPERGUNTA?\nSim");
});

test("o texto da O.S. traz o histórico; se não deu para ler, não afirma 'Não'", () => {
  const fonte = fs.readFileSync(require.resolve("../extensao/mk-main.js"), "utf8");
  const trecho = fonte.slice(fonte.indexOf("function buildTexto"), fonte.indexOf("// ---------- ponte com o popup"));
  const montar = new Function("fmtDate", "PERIODO_PADRAO", trecho + "return buildTexto;")(() => "28/12/2026", "Comercial");
  const com = montar({ historico: { recente: "Sim", tipo: "REPARO", data: "01/12/2026", encerramento: "Trocado o conector" } }, "Ana");
  assert.match(com, /Recente Suporte\/OS: Sim\nTipo: REPARO\nData: 01\/12\/2026\nEncerramento: Trocado o conector\n/);
  const sem = montar({ historico: { recente: "Não" } }, "Ana");
  assert.match(sem, /=== HISTÓRICO ===\nRecente Suporte\/OS: Não\n\n=== ATENDIMENTO ===/);
  // opção desligada no popup: o bloco inteiro sai do texto
  const desligado = montar({ historico: null }, "Ana");
  assert.doesNotMatch(desligado, /HISTÓRICO ===|Recente Suporte/);
  assert.match(desligado, /\n\n=== ATENDIMENTO ===/);
  assert.match(montar({}, "Ana"), /Recente Suporte\/OS:\nTipo:\n/);
});

const { parteRelevante } = require("../extensao/mk-os.js");

test("do encerramento longo, fica só o que vem em RELATO DO CLIENTE", () => {
  const texto = ["Encerramento da ordem de serviço", "QUAL SERVIÇO FOI REALIZADO:", "Reparo", "RELATO DO CLIENTE:",
    "Conexão oscilando à noite.", "", "Testes OK.", "Cabo na porta LAN, o certo era na WAN:", "ajustado.", "OS finalizada pelo operador Fulano"].join("\n");
  assert.strictEqual(parteRelevante(texto),
    "Conexão oscilando à noite.\nTestes OK.\nCabo na porta LAN, o certo era na WAN:\najustado.\nOS finalizada pelo operador Fulano");
});

test("o recorte para na próxima pergunta do formulário e aceita texto na mesma linha", () => {
  const texto = "Relato do cliente: Sem sinal.\nTrocado o conector.\nHÁ VIABILIDADE PARA INSTALAR?\nNão\nMETRAGEM DE CABO:\n30";
  assert.strictEqual(parteRelevante(texto), "Sem sinal.\nTrocado o conector.");
});

test("sem a seção, ou com ela vazia, mantém o texto todo", () => {
  assert.strictEqual(parteRelevante("Encerramento\nPonto instalado."), "Encerramento\nPonto instalado.");
  const vazio = "RELATO DO CLIENTE:\nMETRAGEM DE CABO:\n30";
  assert.strictEqual(parteRelevante(vazio), vazio);
});

const { lerEncerramento } = require("../extensao/mk-os.js");

// Imita a lista e a janela "Visualização de O.S." só com o que o lerEncerramento usa.
function telaFalsa(valoresDosCampos) {
  const campo = { value: "Trocado o conector." };
  const interna = {
    frames: [],
    document: {
      readyState: "complete",
      getElementById: (id) => (id === "WFRInput834983" ? campo : null),
      querySelectorAll: () => valoresDosCampos.map((value) => ({ value })),
    },
  };
  const iframe = { getAttribute: () => "open.do?filter=codos=7", contentWindow: interna };
  const janela = { querySelector: (s) => (s === "iframe" ? iframe : { click() {} }) };
  const topo = { frames: [], document: { getElementById: () => janela } };
  const grade = { getItem: () => ({}) };
  return [topo, { getURLParam: () => "fluxo", callFlow() {} }, grade, { id: 1, codigo: "7" }, 0, 2];
}

test("a data é a do fechamento técnico, lida na aba Encerramento", async () => {
  const r = await lerEncerramento(...telaFalsa(["operador", "22/12/2026 18:12:45", "Responsável"]));
  assert.deepStrictEqual(r, { texto: "Trocado o conector.", data: "22/12/2026" });
});

test("sem um único campo de data e hora, a data fica em branco", async () => {
  assert.strictEqual((await lerEncerramento(...telaFalsa(["operador"]))).data, "");
  assert.strictEqual((await lerEncerramento(...telaFalsa(["21/12/2026 08:08:57", "22/12/2026 18:12:45"]))).data, "");
});

test("sem relato, fica só o que vem em DETALHES ADICIONAIS SOBRE O ATENDIMENTO", () => {
  const texto = ["ORDEM DE SERVIÇO - COMPLETA", "Criado.....: 01/12/2026", "-- DESCRIÇÃO DA O.S --",
    "DETALHES ADICIONAIS SOBRE O ATENDIMENTO:", "Trocado o roteador.", "", "Cliente ciente.",
    "INDICAÇÃO", "---------------------", "Solicitada.....: Não"].join("\n");
  assert.strictEqual(parteRelevante(texto), "Trocado o roteador.\nCliente ciente.");
});

test("o recorte dos detalhes também para em outro título ou pergunta", () => {
  const cabeca = "-- DESCRIÇÃO DA O.S --\nDetalhes adicionais sobre o atendimento: Ajustado o sinal.\n";
  for (const fim of ["-- MATERIAIS --\nCabo", "=============\nFIM", "METRAGEM DE CABO:\n30"]) {
    assert.strictEqual(parteRelevante(cabeca + fim), "Ajustado o sinal.");
  }
});

test("havendo as duas seções, vale o RELATO DO CLIENTE", () => {
  const texto = "DETALHES ADICIONAIS SOBRE O ATENDIMENTO:\nVisita.\nRELATO DO CLIENTE:\nSem sinal.";
  assert.strictEqual(parteRelevante(texto), "Sem sinal.");
});
