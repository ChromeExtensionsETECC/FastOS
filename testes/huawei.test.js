// Uso: node --test testes/*.test.js   (dados fictícios)
const test = require("node:test");
const assert = require("node:assert");
const { offline, apagarTodos } = require("../extensao/huawei.js");

// Imita a lista "Dispositivos off-line": cada linha tem o MAC no texto e uma lixeira.
function listaFalsa(macs, aoClicar) {
  const linhas = [...macs];
  const cliques = [];
  const doc = {
    querySelectorAll: () => linhas.map((mac) => ({
      closest: () => ({ textContent: "Aparelho Endereço MAC: " + mac }),
      click() { cliques.push(mac); aoClicar(linhas, mac); },
    })),
  };
  return { doc, linhas, cliques };
}
const tira = (linhas, mac) => linhas.splice(linhas.indexOf(mac), 1);
const A = "AA:00:00:00:00:01", B = "AA:00:00:00:00:02", C = "AA:00:00:00:00:03";
const rapido = { espera: 0, tentativas: 3 };

test("lê um aparelho por lixeira, identificado pelo MAC", () => {
  assert.deepStrictEqual(offline(listaFalsa([A, B], tira).doc).map((a) => a.mac), [A, B]);
});

test("apaga todos, um clique por aparelho, avisando o andamento", async () => {
  const t = listaFalsa([A, B, C], tira);
  const passos = [];
  const r = await apagarTodos(t.doc, { ...rapido, aoProgresso: (n, total) => passos.push(n + "/" + total) });
  assert.deepStrictEqual(r, { apagados: 3, total: 3, parou: false });
  assert.deepStrictEqual(t.cliques, [A, B, C]);
  assert.deepStrictEqual(passos, ["1/3", "2/3", "3/3"]);
});

test("para se o roteador não apagar, sem insistir", async () => {
  const t = listaFalsa([A, B], () => {});
  assert.deepStrictEqual(await apagarTodos(t.doc, rapido), { apagados: 0, total: 2, parou: true });
  assert.deepStrictEqual(t.cliques, [A]);
});

test("se a lista inteira some de uma vez (tela trocada), não conta como apagado", async () => {
  const t = listaFalsa([A, B, C], (linhas) => linhas.splice(0));
  assert.deepStrictEqual(await apagarTodos(t.doc, rapido), { apagados: 0, total: 3, parou: true });
});

test("não apaga aparelho que entrou na lista depois do clique no botão", async () => {
  const t = listaFalsa([A], (linhas, mac) => { tira(linhas, mac); linhas.push(B); });
  assert.deepStrictEqual(await apagarTodos(t.doc, rapido), { apagados: 1, total: 1, parou: false });
  assert.deepStrictEqual(t.cliques, [A]);
});

// Carrega o script numa página falsa que, como o roteador, só ganha título depois.
function paginaFalsa() {
  const fonte = require("node:fs").readFileSync(require.resolve("../extensao/huawei.js"), "utf8");
  const anexados = [];
  const anexar = (e) => anexados.push(e);
  const linhas = [];
  let tique = () => {};
  const document = {
    title: "",
    body: { textContent: "", appendChild: anexar },
    documentElement: { appendChild: anexar },
    createElement: () => ({ style: {}, addEventListener() {} }),
    querySelectorAll: () => linhas.map((mac) => ({ closest: () => ({ textContent: mac }) })),
  };
  require("node:vm").runInNewContext(fonte, { window: { document }, setInterval: (f) => { tique = f; }, setTimeout, Date });
  return { document, linhas, anexados, tique: () => tique() };
}

test("o botão aparece mesmo com o título definido só depois do carregamento", () => {
  const p = paginaFalsa();
  p.document.title = "HUAWEI WiFi AX2";
  p.linhas.push(A, B);
  p.tique();
  assert.strictEqual(p.anexados.length, 1);
  assert.strictEqual(p.anexados[0].style.display, "block");
  assert.strictEqual(p.anexados[0].textContent, "Apagar todos (2)");
});

test("em página que não é Huawei o botão não aparece", () => {
  const p = paginaFalsa();
  p.document.title = "Outro site";
  p.linhas.push(A);
  p.tique();
  assert.ok(p.anexados.every((b) => b.style.display !== "block"));
});

test("o botão vale para AX2, AX3 e WS, pelo nome no título", () => {
  for (const [titulo, vale] of [["HUAWEI WiFi AX2", true], ["HUAWEI WiFi AX3", true], ["HUAWEI WiFi AX3 Pro", true],
    ["HUAWEI WiFi WS5200", true], ["HUAWEI WiFi WS7000", true], ["HUAWEI WiFi AX6", false], ["Loja Huawei", false], ["WS5200 à venda", false]]) {
    const p = paginaFalsa();
    p.document.title = titulo;
    p.linhas.push(A);
    p.tique();
    assert.strictEqual(p.anexados.length, vale ? 1 : 0, titulo);
  }
});

test("o script só carrega na página de roteador, em qualquer IP", () => {
  const m = require("../extensao/manifest.json");
  assert.deepStrictEqual(m.content_scripts.find((c) => c.js.includes("huawei.js")).matches, ["*://*/html/index.html*"]);
});
