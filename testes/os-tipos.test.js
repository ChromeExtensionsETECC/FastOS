// Uso: node --test testes/*.test.js   (dados fictícios)
const test = require("node:test");
const assert = require("node:assert");
const O = require("../extensao/os-tipos.js");

const base = {
  dataAgendamento: "2027-01-05", periodo: "Manhã", contato: "(13) 99999-9999", conseguiuContato: "Sim",
  clienteDesde: "01/2022", locMaps: "https://maps.google.com/x",
};
const comodo = { ...base, roteador: "Comodato", onu: "Comodato", solicitacao: "Sala para o quarto", cienteCusto: "Sim" };

test("os quatro tipos existem", () => {
  assert.deepStrictEqual(Object.keys(O.TIPOS), ["ponto_adicional", "mud_endereco", "mud_comodo", "reparo_tv"]);
});

test("formulário vazio diz o que falta, e nada é montado sem isso", () => {
  const falta = O.faltando("mud_comodo", O.dadosIniciais("mud_comodo"), "");
  for (const r of ["Data de agendamento", "Período", "Conseguiu contato?", "Roteador", "ONU", "Solicitação", "Atendente"]) assert.ok(falta.includes(r), r);
});

test("mudança de cômodo sai no formato do Service Desk", () => {
  const d = { ...O.dadosIniciais("mud_comodo"), ...comodo };
  assert.deepStrictEqual(O.faltando("mud_comodo", d, "Ana"), []);
  assert.strictEqual(O.montar("mud_comodo", d, "Ana"), [
    "=== O.S MUDANÇA DE CÔMODO ===", "Data: 05/01/2027", "Período: Manhã", "",
    "=== INFORMAÇÕES DO CLIENTE ===", "Roteador: Comodato", "ONU: Comodato",
    "Contato: (13) 99999-9999 (Conseguiu contato: Sim)", "Cliente desde: 01/2022", "Link do Maps: https://maps.google.com/x", "",
    "=== DETALHES O.S ===", "Solicitação: Sala para o quarto", "",
    "=== CUSTO ===", "Cliente ciente da possibilidade de custo? Sim", "",
    "=== AUTORIZAÇÃO / ATENDENTE ===", "Exceção (Torre)? Não", "Atendente: Ana",
  ].join("\n"));
});

test("observação vem destacada no início e 'Após' leva o horário", () => {
  const d = { ...O.dadosIniciais("mud_comodo"), ...comodo, observacao: " Ligar antes ", periodo: "Após", horarioApos: "16h30" };
  const t = O.montar("mud_comodo", d, "Ana");
  assert.ok(t.startsWith("!!! OBSERVAÇÃO !!!\nLigar antes\n!!!!!!!!!!!!!!!!!!\n\n=== O.S"));
  assert.match(t, /Período: Após \(16:30\)/);
});

test("ponto adicional: isento pede motivo; com custo pede valor e vencimento", () => {
  const d = { ...O.dadosIniciais("ponto_adicional"), ...base, solicitacao: "Quarto", planoAtual: "600Mbps", roteadorPrincipal: "Compra", onuPrincipal: "Compra" };
  assert.deepStrictEqual(O.faltando("ponto_adicional", d, "Ana"), ["Motivo da isenção"]);
  assert.match(O.montar("ponto_adicional", { ...d, motivoIsencao: "Upgrade" }, "Ana"), /GERAR CUSTO: Não \(Isento - Motivo: Upgrade\)/);
  const pago = { ...d, gerarCusto: "Sim" };
  assert.deepStrictEqual(O.faltando("ponto_adicional", pago, "Ana"), ["Cliente ciente do custo", "Valor (R$)", "Vencimento"]);
  const t = O.montar("ponto_adicional", { ...pago, cienteCusto: "Sim", valorCusto: "150,00", vencimentoCusto: "2027-02-10", custoPorMetro: true }, "Ana");
  assert.match(t, /GERAR CUSTO: Sim\n {3}- Cliente Ciente: Sim\n {3}- Valor: R\$ 150,00 \(Cobrado por metro\)\n {3}- Vencimento: 10\/02\/2027/);
  assert.match(t, /Upgrade\? Não\nNecessita Roteador\? Não\n/);
});

test("mudança de endereço com ponto adicional gera também a segunda O.S.", () => {
  const d = { ...O.dadosIniciais("mud_endereco"), ...base, podeAdiantar: "Não", enderecoAtual: "Rua A, 1", novoEndereco: "Rua B, 2",
    refNovoEndereco: "padaria", comprovante: "Anexado", pontoAdicional: "Sim", tipoEquipamento: "Comodato", eteccResolve: "Aceitou" };
  assert.deepStrictEqual(O.faltando("mud_endereco", d, "Ana"), []);
  const t = O.montar("mud_endereco", d, "Ana");
  assert.match(t, /Taxa: ISENTO\n\n=== CLIENTE ===/);
  assert.doesNotMatch(t, /Maps/);
  assert.match(t, /Tel: \(13\) 99999-9999 \(Conseguiu contato: Sim\)/);
  assert.deepStrictEqual(O.faltandoPonto(d), ["O ponto adicional será isento"]);
  const p = O.montarPonto({ ...d, paIsento: "Não", paValor: "3,00", paCiente: "Sim", paPorMetro: true }, "Ana");
  assert.match(p, /^=== O\.S PONTO ADICIONAL ===/);
  assert.match(p, /novo endereço \(mudança de endereço\): Rua B, 2 - Ref: padaria/);
  assert.match(p, /Valor: R\$ 3,00 por metro de cabo/);
  assert.doesNotMatch(p, /Maps/);
});

test("reparo de TV: Mini Node exige o sinal, e O.S. recente entra no histórico", () => {
  const d = { ...O.dadosIniciais("reparo_tv"), ...base, descricao: "Sem sinal", dispositivoTV: "Conversor Externo", equipamentoTV: "Mini Node" };
  assert.deepStrictEqual(O.faltando("reparo_tv", d, "Ana"), ["Sinal da fibra"]);
  const t = O.montar("reparo_tv", { ...d, sinalFibra: "-20 dBm", recentOS: "Sim", tipoOSRecente: "Reparo", dataOSRecente: "01/01/2027", encerramentoOSRecente: "Trocado" }, "Ana");
  assert.match(t, /Equipamento: Mini Node\nSinal da Fibra: -20 dBm\nDispositivo: Conversor Externo\nSintonia Realizada\? Não/);
  assert.match(t, /Recente Suporte\/OS: Sim\n {3}- Tipo: Reparo\n {3}- Data: 01\/01\/2027\n {3}- Encerramento: Trocado/);
  assert.doesNotMatch(O.montar("reparo_tv", d, "Ana"), /undefined/);
});

test("completa com os dados do MK e nunca reaproveita os do cliente anterior", () => {
  const geral = ["DATA: 01/01/2027", "Contato: (13) 98888-0000", "Cliente desde: 03/2020", "Link do Maps: ", "",
    "=== HISTÓRICO ===", "Recente Suporte/OS: Sim", "Tipo: REPARO", "Data: 01/12/2026", "Encerramento: linha um", "linha dois", "",
    "=== ATENDIMENTO ==="].join("\n");
  const r = O.completar("reparo_tv", { locMaps: "https://antigo", descricao: "x" }, geral, "");
  assert.deepStrictEqual(r.dados, { locMaps: "", descricao: "x", contato: "(13) 98888-0000", clienteDesde: "03/2020", recentOS: "Sim",
    tipoOSRecente: "REPARO", dataOSRecente: "01/12/2026", encerramentoOSRecente: "linha um\nlinha dois" });
  assert.deepStrictEqual(r.vazios, ["Link do Maps"]);
  assert.strictEqual(O.completar("mud_endereco", {}, geral, "Rua A, 1").dados.enderecoAtual, "Rua A, 1");
  assert.deepStrictEqual(O.completar("mud_comodo", { contato: "velho" }, "", "").vazios, ["Contato", "Cliente desde", "Link do Maps"]);
});

test("normaliza 'cliente desde' e horário como o Service Desk", () => {
  assert.strictEqual(O.clienteDesde("012020"), "01/2020");
  assert.strictEqual(O.clienteDesde("1-20"), "01/2020");
  assert.strictEqual(O.horario("1630"), "16:30");
  assert.strictEqual(O.horario("depois do almoço"), "depois do almoço");
});
