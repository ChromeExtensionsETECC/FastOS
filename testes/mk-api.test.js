// Uso: node --test testes/   (dados fictícios)
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const { consultarCliente } = require("../extensao/mk-api.js");

const pessoa = (extra = {}) => ({
  codpessoa: 7, nomeRazaosocial: "José Teste", contato: "Outra Pessoa", celular: "(19) 99999-0000", fone01: "1933330000",
  datacadastro: "2025-09-01T00:00:00", logradouro: "Rua Um", numero: 10, complementoendereco: "CASA https://maps.app.goo.gl/abc",
  bairro: "Centro", cidade: "Cidade X", latitude: "-22.5", longitude: "-47.4", ...extra,
});
const responde = (data, extra = {}) => async () => ({ ok: true, status: 200, json: async () => ({ total: data.length, data }), ...extra });

test("traz telefone, cliente desde, endereço, link e coordenada do cadastro", async () => {
  const pedidos = [];
  const r = await consultarCliente("JOSE TESTE", "chave", async (url, o) => { pedidos.push([url, o]); return responde([pessoa()])(); });
  assert.deepStrictEqual(
    [r.telefone, r.clienteDesde, r.rota, r.maps, r.link, r.coord, r.aviso],
    ["(19) 99999-0000", "01/09/2025", "Rua Um número 10 CASA Centro - Cidade X", "Rua Um, 10, Centro, Cidade X",
     "https://maps.app.goo.gl/abc", { lat: -22.5, lng: -47.4 }, ""]);
  assert.strictEqual(pedidos.length, 1);
  assert.match(pedidos[0][0], /^\/workspace-api\/api\/v1\/customer\?search=JOSE\+TESTE&.*sys=MK0/);
  assert.deepStrictEqual([pedidos[0][1].method, pedidos[0][1].headers.Authorization], ["GET", "chave"]);
});

test("ignora coordenada vazia, zerada ou fora do Brasil", async () => {
  for (const [latitude, longitude] of [[null, null], ["0", "0"], ["", "-47"], ["40.7", "-74.0"]]) {
    const r = await consultarCliente("José Teste", "k", responde([pessoa({ latitude, longitude })]));
    assert.strictEqual(r.coord, null, `${latitude},${longitude}`);
  }
});

test("não escolhe entre homônimos nem aceita nome parecido ou só de contato", async () => {
  for (const lista of [[pessoa(), pessoa({ codpessoa: 8 })], [pessoa({ nomeRazaosocial: "José Teste Filho" })],
                       [pessoa({ nomeRazaosocial: "Maria", contato: "José Teste" })], []]) {
    const r = await consultarCliente("José Teste", "k", responde(lista));
    assert.strictEqual(r.telefone, undefined);
    assert.ok(r.aviso);
  }
});

test("sem chave não faz pedido; chave recusada e falha de rede viram aviso", async () => {
  let pedidos = 0;
  assert.match((await consultarCliente("José Teste", "", async () => { pedidos++; })).aviso, /F5/);
  assert.strictEqual(pedidos, 0);
  assert.match((await consultarCliente("José Teste", "k", responde([], { ok: false, status: 401 }))).aviso, /recusou/);
  assert.match((await consultarCliente("José Teste", "k", async () => { throw new TypeError("rede"); })).aviso, /não consegui/);
});

test("mk-token.js guarda só a chave que o MK manda para a própria API", () => {
  class XHR { open() {} setRequestHeader() {} }
  const window = {};
  window.top = window;
  vm.runInNewContext(fs.readFileSync(require.resolve("../extensao/mk-token.js"), "utf8"), { window, XMLHttpRequest: XHR });
  const enviar = (url, nome, valor) => { const x = new XHR(); x.open("GET", url); x.setRequestHeader(nome, valor); };
  enviar("/mk/WSMKPermissao.rule", "Authorization", "MKERP outra");
  enviar("https://exemplo.com/x", "Authorization", "de-fora");
  assert.strictEqual(window.__eteccMkToken, undefined);
  enviar("/workspace-api/api/v1/user", "Authorization", "chave-da-api");
  assert.strictEqual(window.__eteccMkToken, "chave-da-api");
});

test("no MK, o endereço do cadastro só vale se o atendimento não disser outro lugar", () => {
  const fonte = fs.readFileSync(require.resolve("../extensao/mk-main.js"), "utf8");
  const trecho = fonte.slice(fonte.indexOf("function enderecoDaApi"), fonte.indexOf("const enderecoCadastro"));
  const usar = (log) => new Function("apiDoCliente", "readEndereco", trecho + "return enderecoDaApi();")(
    () => ({ rota: "Rua São João número 10 Centro - Cidade X", coord: { lat: -22, lng: -47 } }), () => log);
  assert.ok(usar(""));
  assert.ok(usar("RUA SAO JOAO número 10 Casa Centro - Cidade X"));
  assert.strictEqual(usar("Rua São João número 100 Centro - Cidade X"), null);
  assert.strictEqual(usar("Rua Outra número 10 Centro - Cidade X"), null);
});
