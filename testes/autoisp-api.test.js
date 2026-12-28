// Uso: node --test testes/autoisp-api.test.js   (dados fictícios)
const test = require("node:test");
const assert = require("node:assert");
const { consultarAutoisp } = require("../extensao/background.js");

const resposta = (corpo, extra = {}) => ({ ok: true, status: 200, url: "https://autoisp.eteccnet.com.br/x", json: async () => corpo, ...extra });
const cliente = (id, nome, conn = "active") => ({ gpon_client_id: id, subscriber_name: nome, conn_state: conn });

function falso(lista, onu) {
  const pedidos = [];
  const buscar = async (url, opcoes) => {
    pedidos.push({ url, opcoes });
    if (url.includes("/client_search/search")) return resposta(lista);
    return resposta({ gpon_client: { onu_status: onu } });
  };
  return { buscar, pedidos };
}

test("lê o sinal do cliente com o nome igual, ignorando acento e caixa", async () => {
  const f = falso([cliente(1, "José da Silva"), cliente(2, "José da Silva Filho")], { status: "OK", rx_power: "-19.50" });
  const r = await consultarAutoisp("JOSE DA SILVA", f.buscar);
  assert.deepStrictEqual([r.nome, r.sinal, r.status, r.aviso], ["JOSE DA SILVA", "-19.50 dBm", "", ""]);
  assert.match(f.pedidos[1].url, /\/gpon_clients\/1\/detailed_info$/);
});

test("só faz GET, com o login do navegador", async () => {
  const f = falso([cliente(1, "Ana Teste")], { status: "OK", rx_power: "-20 dBm" });
  await consultarAutoisp("Ana Teste", f.buscar);
  for (const p of f.pedidos) {
    assert.strictEqual(p.opcoes.method, "GET");
    assert.strictEqual(p.opcoes.credentials, "include");
  }
});

test("não repete a unidade do sinal", async () => {
  const r = await consultarAutoisp("Ana Teste", falso([cliente(1, "Ana Teste")], { status: "OK", rx_power: "-20 dBm" }).buscar);
  assert.strictEqual(r.sinal, "-20 dBm");
});

test("reconhece LOS e Sem energia", async () => {
  for (const [bruto, esperado] of [["LOS", "LOS"], ["Dying Gasp", "Sem energia"], ["power off", "Sem energia"], ["Outro Estado", "Outro Estado"]]) {
    const r = await consultarAutoisp("Ana Teste", falso([cliente(1, "Ana Teste")], { status: bruto, rx_power: null }).buscar);
    assert.strictEqual(r.status, esperado, bruto);
  }
});

test("ignora conexão cancelada", async () => {
  const f = falso([cliente(1, "Ana Teste", "canceled"), cliente(2, "Ana Teste")], { status: "OK", rx_power: "-21" });
  await consultarAutoisp("Ana Teste", f.buscar);
  assert.match(f.pedidos[1].url, /\/2\/detailed_info$/);
});

test("com duas conexões ativas não escolhe nenhuma", async () => {
  const f = falso([cliente(1, "Ana Teste"), cliente(2, "Ana Teste")], {});
  const r = await consultarAutoisp("Ana Teste", f.buscar);
  assert.strictEqual(r.sinal, "");
  assert.match(r.aviso, /2 conexões/);
  assert.strictEqual(f.pedidos.length, 1);
});

test("avisa quando não encontra ou não há leitura", async () => {
  assert.match((await consultarAutoisp("Ana Teste", falso([], {}).buscar)).aviso, /não encontrei/);
  assert.match((await consultarAutoisp("Ana Teste", falso([cliente(1, "Ana Teste")], { status: null, rx_power: null }).buscar)).aviso, /sem leitura/);
});

test("avisa para fazer login quando a sessão não existe", async () => {
  for (const extra of [{ ok: false, status: 401 }, { url: "https://autoisp.eteccnet.com.br/users/sign_in" }]) {
    const r = await consultarAutoisp("Ana Teste", async () => resposta(null, extra));
    assert.match(r.aviso, /login no AutoISP/);
  }
});

test("falha de rede vira aviso, sem estourar", async () => {
  const r = await consultarAutoisp("Ana Teste", async () => { throw new TypeError("rede"); });
  assert.match(r.aviso, /não consegui consultar/);
});

const com = (id, nome, login) => ({ ...cliente(id, nome), pppoe_username: login });

test("com PPPoE, acha a conexão certa mesmo com nome diferente no AutoISP", async () => {
  const f = falso([com(1, "Outro Nome", "outro1"), com(2, "Ana T. Teste", "AnaT12")], { status: "OK", rx_power: "-20" });
  const r = await consultarAutoisp("Ana Teste", f.buscar, "anat12");
  assert.deepStrictEqual([r.nome, r.sinal], ["Ana Teste", "-20 dBm"]);
  assert.match(f.pedidos[0].url, /pppoe_username=anat12$/);
  assert.match(f.pedidos[1].url, /\/2\/detailed_info$/);
});

test("se a busca por PPPoE não servir, busca pelo nome e filtra pelo PPPoE", async () => {
  const pedidos = [];
  const r = await consultarAutoisp("Ana Teste", async (url) => {
    pedidos.push(url);
    if (url.includes("pppoe_username=")) return resposta([com(9, "Cliente Qualquer", "x")]); // parâmetro ignorado
    if (url.includes("subscriber_name=")) return resposta([com(1, "Ana Teste", "ana1"), com(2, "Ana Teste", "ana2")]);
    return resposta({ gpon_client: { onu_status: { status: "OK", rx_power: "-22" } } });
  }, "ana2");
  assert.strictEqual(r.sinal, "-22 dBm");
  assert.match(pedidos.at(-1), /\/2\/detailed_info$/);
});

test("nunca usa conexão de outro PPPoE", async () => {
  const f = falso([com(1, "Ana Teste", "ana1")], { status: "OK", rx_power: "-20" });
  const r = await consultarAutoisp("Ana Teste", f.buscar, "ana2");
  assert.strictEqual(r.sinal, "");
  assert.match(r.aviso, /PPPoE/);
  assert.ok(f.pedidos.every((p) => p.url.includes("/search")));
});

// A escolha entre a consulta e a tela fica no mk-main.js: testa o trecho real do arquivo.
test("no MK, a consulta vale antes da tela, e a tela fica de reserva", () => {
  const fonte = require("node:fs").readFileSync(require.resolve("../extensao/mk-main.js"), "utf8");
  const trecho = fonte.slice(fonte.indexOf("const SINAL_MAX_AGE"), fonte.indexOf("let AUTOISP_API"));
  const escolher = (api, tela) => new Function("AUTOISP_API", trecho + "return escolherSinal;")(api)(tela, "Ana Teste").sinal;
  const agora = Date.now();
  const tela = { nome: "Ana Teste", sinal: "-25 dBm", status: "", t: agora };
  assert.strictEqual(escolher({ nome: "Ana Teste", sinal: "-20 dBm", status: "", t: agora }, tela), "-20 dBm");
  assert.strictEqual(escolher({ nome: "Ana Teste", sinal: "", status: "", aviso: "x", t: agora }, tela), "-25 dBm");
  assert.strictEqual(escolher({ nome: "Outro Cliente", sinal: "-20 dBm", status: "", t: agora }, tela), "-25 dBm");
  assert.strictEqual(escolher(null, null), "");
});
