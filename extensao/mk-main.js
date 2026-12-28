// Roda no mundo da página (MAIN), só no frame principal do MK.
// 1) Em segundo plano, guarda o que você já viu (aba da prancheta, cadastro...).
// 2) Mostra um checklist discreto no canto da tela.
// 3) Quando o popup pede, monta o texto da O.S.
(function () {
  "use strict";
  if (window !== window.top) return;
  if (window.__etecc_loaded) return;
  window.__etecc_loaded = true;

  const PERIODO_PADRAO = "Horário Comercial";
  const CACHE_MAX_AGE = 20 * 60 * 1000; // dados vistos há mais que isso são lidos de novo
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- utilidades ----------
  function childFrames(win) {
    const out = [];
    for (let i = 0; i < win.frames.length; i++) {
      try { void win.frames[i].document; out.push(win.frames[i]); } catch (e) { /* cross-origin */ }
    }
    return out;
  }
  function allFrames(win, acc = []) {
    acc.push(win);
    childFrames(win).forEach((f) => allFrames(f, acc));
    return acc;
  }
  function byTitle(doc, startsWith) {
    return [...doc.querySelectorAll("button[title]")].find((b) => b.title.startsWith(startsWith));
  }
  // Frame que contém os botões das abas do "Históricos da Conexão"
  function findHistFrame() {
    const frames = allFrames(window.top);
    for (let i = frames.length - 1; i >= 0; i--) {
      try {
        const b = byTitle(frames[i].document, "Relação de atendimentos associados");
        if (b && b.getBoundingClientRect().width > 0) return frames[i];
      } catch (e) {}
    }
    return null;
  }
  function headers(grid) {
    return grid.config.columns.map((c) => (c.header && c.header[0] && c.header[0].text) || "");
  }
  // Procura (nos sub-frames de F) o grid mais novo cujo cabeçalho satisfaz o teste
  function findGrid(F, test) {
    const subs = allFrames(F).slice(1);
    for (let i = subs.length - 1; i >= 0; i--) {
      try {
        const el = subs[i].document.querySelector(".webix_dtable");
        if (el && subs[i].webix) {
          const g = subs[i].webix.$$(el);
          if (g && test(headers(g))) return g;
        }
      } catch (e) {}
    }
    return null;
  }
  async function clickAndRead(F, btnTitle, test) {
    const btn = byTitle(F.document, btnTitle);
    if (!btn) throw new Error("Botão não encontrado: " + btnTitle);
    const before = findGrid(F, test);
    btn.click();
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const g = findGrid(F, test);
      if (g && g !== before) { await sleep(1200); return findGrid(F, test).serialize(); }
    }
    const g = findGrid(F, test);
    if (g) { await sleep(600); return g.serialize(); }
    return [];
  }
  const isSess = (h) => h.includes("Called ID");

  // ---------- datas ----------
  function parseDate(s) {
    if (!s) return null;
    const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  }
  const p2 = (n) => String(n).padStart(2, "0");
  const fmtDate = (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const fmtDTS = (d) => `${fmtDate(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;

  // ---------- atendimento aberto ----------
  // Frame do atendimento aberto (o que tem as ferramentas "Histórico da conexão" etc.)
  function findAtendFrame() {
    const fr = allFrames(window.top);
    for (let i = fr.length - 1; i >= 0; i--) {
      try {
        const b = byTitle(fr[i].document, "Histórico da conexão");
        if (b && b.getBoundingClientRect().width > 0) return fr[i];
      } catch (e) {}
    }
    return null;
  }
  // Nome no campo "Cliente" (input mais próximo do rótulo)
  function readNomeCliente(doc) {
    const labs = [...doc.querySelectorAll("*")].filter(
      (e) => e.children.length <= 1 && /^\s*Cliente\s*\*?\s*$/.test(e.textContent || "") && e.getBoundingClientRect().width > 0
    );
    const ins = [...doc.querySelectorAll("input")].filter((i) => i.value && i.getBoundingClientRect().width > 0);
    if (!labs.length || !ins.length) return "";
    const lr = labs[0].getBoundingClientRect();
    ins.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return Math.hypot(ra.left - lr.left, ra.top - lr.bottom) - Math.hypot(rb.left - lr.left, rb.top - lr.bottom);
    });
    return ins[0].value.trim();
  }
  // "Username" (PPPoE) do rodapé de Históricos da Conexão. Só vale se o "Cliente" da janela for o do atendimento.
  function readUsername(cliente) {
    for (const w of allFrames(window.top)) {
      try {
        const doc = w.document;
        const lab = [...doc.querySelectorAll("*")].find(
          (e) => e.children.length <= 1 && /^\s*Username\s*$/.test(e.textContent || "") && e.getBoundingClientRect().width > 0
        );
        if (!lab) continue;
        const l = lab.getBoundingClientRect();
        // o campo logo abaixo do rótulo (se estiver vazio, não pega o vizinho)
        const campo = [...doc.querySelectorAll("input")].find((i) => {
          const r = i.getBoundingClientRect();
          return r.width > 0 && Math.abs(r.left - l.left) < 20 && r.top >= l.top && r.top - l.bottom < 30;
        });
        if (campo && campo.value && mesmoCliente(readNomeCliente(doc), cliente)) return campo.value.trim();
      } catch (e) {}
    }
    return "";
  }
  function clientKey() {
    const A = findAtendFrame();
    return A ? readNomeCliente(A.document) : "";
  }

  // ---------- memória do que já foi visto (por cliente) ----------
  const CACHE = {};
  function entry(key) { return CACHE[key] || (CACHE[key] = {}); }
  const fresh = (e) => e && Date.now() - e.t < CACHE_MAX_AGE;

  // ---------- dados enviados ao Service Desk (via mk-bridge.js -> servicedesk.js) ----------
  function lerRelato() {
    for (const w of allFrames(window.top)) {
      let d;
      try { d = w.document; } catch (e) { continue; }
      if (!d.body) continue;
      const ta = acharCaixaRelato(d);
      if (ta && ta.value) return ta.value;
    }
    return "";
  }
  function dadosServiceDesk() {
    const key = clientKey();
    buscarApi(key);
    const c = CACHE[key] || {};
    const login = key ? readUsername(key) : "";
    if (login) entry(key).pppoe = login; // lembra depois que a janela é fechada
    const eq = readEquipamentos();
    const quedas = fresh(c.sess)
      ? c.sess.rows
          .map((s) => ({ ini: parseDate(s.start), fim: parseDate(s.stop), motivo: s.stop_info || "" }))
          .filter((s) => s.ini)
          .sort((a, b) => b.ini - a.ini)
          .map((s) => `${fmtDTS(s.ini)}\t${s.fim ? fmtDTS(s.fim) : ""}\t${s.motivo}`)
          .join("\n")
      : "";
    const sg = escolherSinal(AUTOISP, key);
    return {
      maps: linkMaps(), endereco: enderecoAtual(), cliente: key || "", pppoe: (key && (CACHE[key] || {}).pppoe) || "",
      telefone: telefoneAtual(), roteador: eq.roteador || "", onu: eq.onu || "",
      clienteDesde: c.cadastro || apiDoCliente().clienteDesde || "", quedas, sinal: sg.sinal || "", relato: lerRelato(), visivel: document.visibilityState === "visible", t: Date.now(),
    };
  }

  // ---------- coordenada registrada pelo técnico no app ----------
  // Tela: Históricos da Conexão > última O.S. > "Interações APP's Móveis"; vale a linha "Iniciando Serviço"
  const RE_COORD = /(-?\d{1,2}\.\d{3,})[\s,;]+(-?\d{1,3}\.\d{3,})/;
  function lerCoordenadaGrid(g) {
    const cols = g.config.columns;
    const col = (re) => cols.find((c) => re.test((c.header && c.header[0] && c.header[0].text) || ""));
    const cCoord = col(/Coordenada/i), cDesc = col(/Descri/i), cData = col(/Data/i);
    if (!cCoord || !cDesc) return null;
    let melhor = null;
    for (const r of g.serialize()) {
      const texto = (c) => String((g.getText && r.id != null ? g.getText(r.id, c.id) : r[c.id]) || "");
      if (!/Iniciando\s+Servi/i.test(texto(cDesc))) continue;
      const m = RE_COORD.exec(texto(cCoord));
      if (!m || (!Number(m[1]) && !Number(m[2]))) continue;
      const d = cData && /(\d{2})\/(\d{2})\/(\d{4})\D+(\d{2}):(\d{2})(?::(\d{2}))?/.exec(texto(cData));
      const quando = d ? new Date(+d[3], d[2] - 1, +d[1], +d[4], +d[5], +(d[6] || 0)).getTime() : 0;
      if (!melhor || quando >= melhor.quando) melhor = { lat: m[1], lng: m[2], quando };
    }
    return melhor;
  }
  function guardarCoordenadaTecnico() {
    const key = clientKey();
    if (!key || !findHistFrame()) return; // só vale a O.S. aberta a partir do histórico deste cliente
    for (const w of allFrames(window.top)) {
      try {
        if (!w.webix) continue;
        for (const el of w.document.querySelectorAll(".webix_dtable")) {
          if (!el.getBoundingClientRect().width) continue;
          const g = w.webix.$$(el);
          const c = g && lerCoordenadaGrid(g);
          const atual = entry(key).coord;
          if (c && (!atual || c.quando >= atual.quando)) entry(key).coord = c; // fica com o serviço mais recente
        }
      } catch (e) {}
    }
  }
  const coordenadaTecnico = () => (CACHE[clientKey()] || {}).coord || null;

  // Roda em segundo plano: guarda cadastro e, quando a aba da prancheta carrega, as sessões
  function observe() {
    try {
      const F = findHistFrame();
      const key = clientKey();
      if (!F || !key) throw new Error("sem histórico aberto");
      const c = entry(key);
      const cad = readCadastro(F);
      if (cad) c.cadastro = cad;
      const g = findGrid(F, isSess);
      if (g && g.count() > 0 && (!c.sess || c.sess.grid !== g)) {
        c.sess = { rows: g.serialize(), t: Date.now(), grid: g };
      }
    } catch (e) {}
    try { guardarEnderecoCadastro(); } catch (e) {}
    try { guardarCoordenadaTecnico(); } catch (e) {}
    // manda o endereço lido (log ou cadastro) para a ponte descobrir o técnico da região
    try { window.dispatchEvent(new CustomEvent("etecc-endereco", { detail: JSON.stringify(enderecoAtual()) })); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent("etecc-sd", { detail: JSON.stringify(dadosServiceDesk()) })); } catch (e) {}
    try { atualizarChecklist(); } catch (e) {}
  }
  setInterval(observe, 1500);

  // ---------- abertura do atendimento: pré-preenche o "Relato do Cliente ou Técnico" ----------
  // Modelo:  RELATO: / TELEFONE: / OPERADOR: <nome da extensão>. O relato é escrito por você.
  // O telefone fica em branco por enquanto (fonte ainda a definir: tela nativa ou Huggy).
  let ATENDENTE = "";
  window.addEventListener("etecc-atendente", (ev) => {
    try { ATENDENTE = JSON.parse(ev.detail || '""') || ""; } catch (e) { ATENDENTE = ""; }
  });
  // Telefone: o último número lido no Huggy (aba aberta na conversa do cliente), se for recente
  let HUGGY = null;
  window.addEventListener("etecc-huggy", (ev) => {
    try { HUGGY = JSON.parse(ev.detail || "null"); } catch (e) { HUGGY = null; }
  });
  let ROTULOS = null;
  window.addEventListener("etecc-rotulos", (ev) => {
    try { ROTULOS = JSON.parse(ev.detail || "null"); } catch (e) { ROTULOS = null; }
  });
  let NATIVE = null;
  window.addEventListener("etecc-native", (ev) => {
    try { NATIVE = JSON.parse(ev.detail || "null"); } catch (e) { NATIVE = null; }
  });
  let HUGGY_LISTA = [];
  window.addEventListener("etecc-huggylista", (ev) => {
    try { HUGGY_LISTA = JSON.parse(ev.detail || "[]") || []; } catch (e) { HUGGY_LISTA = []; }
  });
  // nomes comparados sem acento, sem maiúsculas e sem palavras de ligação (de, da, dos...)
  const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e", "the", "jr", "filho", "neto"]);
  const tokensNome = (s) => new Set(
    String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .split(/[^a-z]+/).filter((t) => t.length >= 3 && !LIGACAO.has(t))
  );
  // "EDUARDO CAETANO FERREIRA(FUNCIONARIO) CPF: ... COD: ..." -> "EDUARDO CAETANO FERREIRA"
  function lerNomeAbertura(d) {
    for (const i of d.querySelectorAll("input")) {
      const v = String(i.value || "");
      if (/CPF\s*:|COD\s*:/i.test(v)) return v.split(/\s+CPF\s*:|\s+COD\s*:|\(/i)[0].trim();
    }
    return "";
  }
  // Telefone da abertura:
  //  1) com o cliente escolhido no MK: a conversa do Huggy cujo nome divide algum nome/sobrenome com ele
  //     (mais nomes em comum primeiro; empate = a mais recente);
  //  2) senão, uma ligação recente do Native (não tem nome para comparar);
  //  3) sem cliente escolhido ainda: o número lido mais recentemente.
  // Conversa do Huggy de outra pessoa não é usada (melhor em branco do que o número errado).
  function lerTelefoneAbertura(nomeMK) {
    const lim = Date.now() - 60 * 60 * 1000;
    const nat = NATIVE && NATIVE.tel && NATIVE.t > lim ? NATIVE : null;
    const lista = (HUGGY_LISTA.length ? HUGGY_LISTA : HUGGY ? [HUGGY] : []).filter((x) => x && x.tel && x.t > lim);
    const meus = tokensNome(nomeMK);
    if (!meus.size) {
      const todos = [...lista, ...(nat ? [nat] : [])].sort((a, b) => b.t - a.t);
      return todos.length ? todos[0].tel : "";
    }
    let melhor = null, nota = 0;
    for (const h of lista) {
      const n = [...tokensNome(h.nome)].filter((t) => meus.has(t)).length;
      if (n > nota || (n === nota && n > 0 && melhor && h.t > melhor.t)) { melhor = h; nota = n; }
    }
    return melhor ? melhor.tel : nat ? nat.tel : "";
  }
  // Ao clicar na caixa "Relato do Cliente ou Técnico" (vazia), insere o modelo pronto, uma vez por abertura
  function inserirModelo(ta, w) {
    if (CFG.preRelato === false) return; // pré-relato desligado nas configurações
    if (ta.value.trim() || ta.dataset.eteccPreenchido) return;
    ta.dataset.eteccPreenchido = "1"; // apagar o texto depois não o recoloca
    // nomes dos campos: os do popup (engrenagem) ou, em branco, os padrões
    const rot = (k, pad) => String((ROTULOS && ROTULOS[k]) || "").trim() || pad;
    const cab = rot("relato", "RELATO:") + " ";
    const texto = `${cab}\n\n${rot("telefone", "TELEFONE:")} ${CFG.telAbertura === true ? lerTelefoneAbertura(lerNomeAbertura(ta.ownerDocument)) : ""}\n\n${rot("operador", "OPERADOR:")} ${ATENDENTE}`;
    ta.value = texto;
    try { const v = w.webix && w.webix.$$(ta); if (v && v.setValue) v.setValue(texto); } catch (e) {}
    for (const tipo of ["input", "change"]) ta.dispatchEvent(new Event(tipo, { bubbles: true }));
    try { ta.focus(); ta.setSelectionRange(cab.length, cab.length); } catch (e) {}
  }
  // acha a caixa do relato: o textarea visível cujo "bloco" (até 4 níveis acima) tem o rótulo
  function acharCaixaRelato(d) {
    for (const t of d.querySelectorAll("textarea")) {
      const r = t.getBoundingClientRect();
      if (r.width < 120 || r.height < 40) continue;
      let p = t.parentElement;
      for (let up = 0; p && up < 4; up++, p = p.parentElement) {
        // o MK usa espaço "não separável" ( ) nos rótulos: por isso \s em vez de espaço comum
        const txt = p.innerText || "";
        if (/Relato/i.test(txt)) { // primeiro bloco acima que tem algum rótulo "Relato"
          if (/Relato\s+do\s+Cliente\s+ou\s+T/i.test(txt) && !/Relato\s+sobre\s+o\s+tempo/i.test(txt)) return t;
          break;
        }
      }
    }
    return null;
  }
  function preencherAbertura() {
    for (const w of allFrames(window.top)) {
      let d;
      try { d = w.document; } catch (e) { continue; }
      if (!d.body) continue;
      const velho = d.getElementById("etecc-ok-relato"); // botão ✅ das versões anteriores
      if (velho) velho.remove();
      const ta = acharCaixaRelato(d);
      if (!ta || ta.dataset.eteccEscuta) continue;
      ta.dataset.eteccEscuta = "1";
      ta.addEventListener("focus", () => inserirModelo(ta, w));
      ta.addEventListener("click", () => inserirModelo(ta, w));
    }
  }
  setInterval(() => { try { preencherAbertura(); } catch (e) {} }, 400);

  // ---------- leitura da tela do atendimento ----------
  // "Data cadastro" no cabeçalho do histórico
  function readCadastro(F) {
    const d = F.document;
    const re = /^\d{2}\/\d{2}\/\d{4}$/;
    const labelEl = [...d.querySelectorAll("*")].find(
      (e) => e.children.length <= 1 && /^\s*Data cadastro\s*$/i.test(e.textContent || "")
    );
    const inputs = [...d.querySelectorAll("input")].filter((i) => re.test(i.value));
    if (labelEl && inputs.length) {
      const lr = labelEl.getBoundingClientRect();
      inputs.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return Math.hypot(ra.left - lr.left, ra.top - lr.bottom) - Math.hypot(rb.left - lr.left, rb.top - lr.bottom);
      });
      return inputs[0].value;
    }
    return inputs.length ? inputs[inputs.length - 1].value : "";
  }

  // Telefone de abertura: está no relato do início do atendimento (log aberto ao lado)
  function readTelefone() {
    const A = findAtendFrame();
    if (!A) return "";
    for (const sub of allFrames(A).slice(1)) {
      try {
        if (!/to-do/.test(sub.document.location.pathname)) continue;
        const txt = sub.document.body.innerText || "";
        // o log mostra o mais novo primeiro: a abertura é a última ocorrência
        const i = txt.lastIndexOf("Relato do cliente ou técnico de suporte no local");
        if (i < 0) continue;
        let seg = txt.slice(i + 48);
        const fim = seg.search(/\n\s*(Público|Privado)\s*\n/);
        if (fim > 0) seg = seg.slice(0, fim);
        const tel = extractPhone(seg.slice(0, 600));
        if (tel) return tel;
      } catch (e) {}
    }
    return "";
  }
  // Endereço do cadastro: linha "Endereço do atendimento: ..." do bloco "Principais informações sobre o cliente"
  function readEndereco() {
    const A = findAtendFrame();
    if (!A) return "";
    for (const sub of allFrames(A).slice(1)) {
      try {
        if (!/to-do/.test(sub.document.location.pathname)) continue;
        const txt = sub.document.body.innerText || "";
        const ms = [...txt.matchAll(/Endereço do atendimento:\s*([^\n]+)/g)];
        if (ms.length) return ms[ms.length - 1][1].replace(/\s+/g, " ").trim();
      } catch (e) {}
    }
    return "";
  }
  // ---------- endereço do cadastro (tela "Edição de pessoas ou empresas") ----------
  // Plano B do endereço: se o log do atendimento não tem, usa o do cadastro quando essa tela está (ou esteve)
  // aberta para o mesmo cliente. O que foi lido fica guardado por cliente (CACHE[nome].endCad).
  // Valor do campo (input/select) logo abaixo do rótulo
  function campoPerto(d, re) {
    const labs = [...d.querySelectorAll("*")].filter(
      (e) => e.children.length <= 1 && re.test(e.textContent || "") && e.getBoundingClientRect().width > 0
    );
    if (!labs.length) return "";
    const campos = [...d.querySelectorAll("input, select, textarea")].filter(
      (i) => i.type !== "hidden" && i.type !== "checkbox" && i.getBoundingClientRect().width > 0
    );
    for (const lab of labs) {
      const lr = lab.getBoundingClientRect();
      let melhor = null, dist = 1e9;
      for (const c of campos) {
        const r = c.getBoundingClientRect(), dx = r.left - lr.left, dy = r.top - lr.bottom;
        if (Math.abs(dx) > 40 || dy < -8 || dy > 40) continue;
        const dd = Math.hypot(dx, dy);
        if (dd < dist) { dist = dd; melhor = c; }
      }
      if (melhor) {
        const v = melhor.tagName === "SELECT" ? (melhor.selectedOptions[0] || {}).text : melhor.value;
        return String(v || "").replace(/\s+/g, " ").trim();
      }
    }
    return "";
  }
  const rotuloCampo = (nome) => new RegExp("^\\s*" + nome + "\\s*\\*?\\s*$", "i");
  function readEnderecoCadastro() {
    for (const w of allFrames(window.top)) {
      let d;
      try { d = w.document; } catch (e) { continue; }
      if (!d.body) continue;
      const logradouro = campoPerto(d, rotuloCampo("Logradouro"));
      if (!logradouro) continue;
      const c = {
        nome: campoPerto(d, rotuloCampo("Nome\\s*\\/\\s*Raz.o\\s+Social")),
        logradouro,
        numero: campoPerto(d, rotuloCampo("N.mero")),
        compl: campoPerto(d, rotuloCampo("Complemento")),
        referencia: campoPerto(d, rotuloCampo("Refer.ncia")),
        bairro: campoPerto(d, rotuloCampo("Bairro")),
        cidade: campoPerto(d, rotuloCampo("Cidade")),
        estado: campoPerto(d, rotuloCampo("Estado")),
        cep: campoPerto(d, rotuloCampo("Cep")),
      };
      if (c.nome && c.cidade) return c;
    }
    return null;
  }
  // Alguns cadastros já trazem o link do Maps (geralmente digitado no Complemento): se houver, é ele que vale
  const RE_LINK_MAPS = /(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps)[^\s]*/i;
  function acharLinkMaps(txt) {
    const m = RE_LINK_MAPS.exec(String(txt || ""));
    if (!m) return "";
    return /^https?:\/\//i.test(m[0]) ? m[0] : "https://" + m[0];
  }
  const semLink = (txt) => String(txt || "").replace(new RegExp(RE_LINK_MAPS.source, "ig"), " ").replace(/\s+/g, " ").trim();
  // no mesmo formato do log ("Rua X número 373 CASA Bairro - Cidade"), que é o que a escala de técnicos entende
  const enderecoParaRota = (c) => `${c.logradouro} número ${c.numero || "S/N"} ${semLink(c.compl)} ${c.bairro} - ${c.cidade}`.replace(/\s+/g, " ").trim();
  // só rua, número, bairro e cidade (sem complemento nem CEP: atrapalham a localização)
  const enderecoParaMaps = (c) => [c.logradouro + (c.numero ? ", " + c.numero : ""), c.bairro, c.cidade + (c.estado ? " - " + c.estado : "")].filter(Boolean).join(", ");
  function guardarEnderecoCadastro() {
    const key = clientKey(), cad = key && readEnderecoCadastro();
    if (!cad) return;
    const meus = tokensNome(key), dele = tokensNome(cad.nome);
    const iguais = [...dele].filter((t) => meus.has(t)).length;
    if (!meus.size || iguais < Math.min(2, meus.size)) return; // é o cadastro de outra pessoa: não usa
    entry(key).endCad = { rota: enderecoParaRota(cad), maps: enderecoParaMaps(cad), link: acharLinkMaps(cad.compl) || acharLinkMaps(cad.referencia), t: Date.now() };
  }
  // ---------- cadastro pela API do MK (mk-api.js) ----------
  // Completa o que a tela não mostrar; o que está na tela continua valendo.
  const apiDoCliente = () => (CACHE[clientKey()] || {}).api || {};
  function buscarApi(key) {
    if (!key) return Promise.resolve();
    const c = entry(key);
    if (c.apiPedido) return c.apiPedido;
    const validade = c.api && !c.api.aviso ? CACHE_MAX_AGE : 15 * 1000;
    if (c.api && Date.now() - c.api.t < validade) return Promise.resolve();
    c.apiPedido = window.EteccMkApi.consultarCliente(key, window.top.__eteccMkToken)
      .then((r) => { c.api = r; })
      .finally(() => { c.apiPedido = null; });
    return c.apiPedido;
  }
  // O cadastro é da pessoa, não da conexão: endereço/ponto só valem se o atendimento não disser outro lugar.
  function enderecoDaApi() {
    const a = apiDoCliente();
    if (!a.rota) return null;
    const simples = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const log = simples(readEndereco());
    const [rua] = simples(a.rota).split(" numero ");
    const numero = (simples(a.rota).match(/ numero (\S+)/) || [])[1];
    if (log && !(log.startsWith(rua + " numero " + numero + " "))) return null;
    return { rota: a.rota, maps: a.maps, link: a.link, coord: a.coord };
  }
  const enderecoCadastro = () => (CACHE[clientKey()] || {}).endCad || enderecoDaApi();
  const telefoneAtual = () => readTelefone() || apiDoCliente().telefone || "";
  // endereço usado na O.S., no checklist e na escala: o do log; se faltar, o do cadastro
  const enderecoAtual = () => semLink(readEndereco()) || (enderecoCadastro() || {}).rota || "";
  // Link do Google Maps (busca pelo endereço, sem chave nem consulta externa: abre o Maps já no endereço)
  function linkMaps() {
    const tec = coordenadaTecnico(); // ponto marcado pelo técnico no local: é o mais preciso
    if (tec) return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(tec.lat + "," + tec.lng);
    const cad = enderecoCadastro();
    const log = readEndereco();
    const pronto = (cad && cad.link) || acharLinkMaps(log); // o cadastro/atendimento já tem o link do Maps: usa ele
    if (pronto) return pronto;
    const ponto = (enderecoDaApi() || {}).coord; // coordenada do cadastro: mais precisa que buscar pelo texto
    if (ponto) return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(ponto.lat + "," + ponto.lng);
    let q = "";
    if (cad && cad.maps) {
      q = cad.maps; // cadastro do cliente: campos separados (rua, número, bairro, cidade), sem complemento
    } else if (log) {
      // "Rua X número 253 CASA VERDE Bairro - Cidade": o complemento vem misturado com o bairro, então
      // usamos só rua + número + cidade (o complemento atrapalharia a localização)
      const m = log.match(/^(.*?)\s+n[úu]mero\s+(\S+)\s*(.*?)\s+-\s+([^-]+)$/i);
      q = m ? `${m[1].trim()}, ${m[2]}, ${m[4].trim()}` : log.replace(/\s+n[úu]mero\s+/i, ", ").replace(/\s+-\s+/g, ", ").replace(/\s+/g, " ").trim();
    }
    return q ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) : "";
  }

  function extractPhone(s) {
    const cleaned = s.replace(/\+?55[\s-]?(?=\(?\d{2}\)?[\s-]?\d{4,5}[\s-]?\d{4})/g, "");
    const m = cleaned.match(/\(?(\d{2})\)?[\s.-]?(\d{4,5})[\s.-]?(\d{4})(?!\d)/);
    if (!m) return "";
    const num = m[2] + m[3];
    return `(${m[1]}) ${num.length === 9 ? num.slice(0, 5) + "-" + num.slice(5) : num.slice(0, 4) + "-" + num.slice(4)}`;
  }

  // Roteador / ONU: vêm das "Tags de classificação deste cliente" do atendimento
  function mapEquip(s) {
    if (!s) return "";
    if (/COMODATO/i.test(s)) return "Comodato";
    if (/COMPRA/i.test(s)) return "Compra";
    if (/SMART/i.test(s)) return "Smart-Pré";
    return "";
  }
  function readEquipamentos() {
    const res = { roteador: "", onu: "", tags: [] };
    const A = findAtendFrame();
    if (!A) return res;
    try {
      const boxes = [...A.document.querySelectorAll(".HTMLGroupBox, textarea")];
      for (const box of boxes) {
        const txt = box.tagName === "TEXTAREA" ? box.value : box.innerText;
        const lines = (txt || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!lines.some((l) => /COMODATO|COMPRA/i.test(l))) continue;
        res.tags = lines;
        // Define pelas palavras COMODATO / COMPRA:
        // 1) linha "ROTEADOR ..." / "ONU ..." vale para o respectivo equipamento;
        // 2) as demais tags com COMODATO/COMPRA (ex.: "KIT GIGA COMODATO") valem para os dois.
        const r = lines.find((l) => /^ROTEADOR/i.test(l) && /COMODATO|COMPRA/i.test(l));
        const o = lines.find((l) => /^ONU/i.test(l) && /COMODATO|COMPRA/i.test(l));
        // "KIT COMPRA" / "KIT COMODATO" tem prioridade: vale para os dois
        const gerais0 = lines.filter((l) => !/^(ROTEADOR|ONU)\b/i.test(l) && /COMODATO|COMPRA/i.test(l));
        const kits = gerais0.filter((l) => /\bKIT\b/i.test(l));
        const gerais = [...new Set((kits.length ? kits : gerais0).map(mapEquip).filter(Boolean))];
        const geral = gerais.length === 1 ? gerais[0] : ""; // se as tags divergirem, não chuta
        res.roteador = (r && mapEquip(r)) || geral;
        res.onu = (o && mapEquip(o)) || geral;
        return res;
      }
    } catch (e) {}
    return res;
  }

  // ---------- técnico da região (calculado pela ponte, mk-bridge.js, com a escala do dia) ----------
  let TECNICO = { ok: false, linha: "" };
  window.addEventListener("etecc-tecnico", (ev) => {
    try { TECNICO = JSON.parse(ev.detail || "{}") || TECNICO; } catch (e) {}
  });

  // ---------- checklist discreto no canto da tela ----------
  function itensChecklist() {
    if (!findAtendFrame()) return null;
    const c = CACHE[clientKey()] || {};
    const equip = readEquipamentos();
    const tel = telefoneAtual();
    const endLog = readEndereco();
    const end = enderecoAtual();
    const maps = linkMaps();
    const desde = c.cadastro || apiDoCliente().clienteDesde || "";
    const sg = escolherSinal(AUTOISP, clientKey());
    const api = apiDoCliente();
    return [
      { t: "API MK", ok: !!api.t && !api.aviso, v: !api.t ? "consultando…" : api.aviso || "cadastro carregado" },
      { t: "Sinal", ok: !!sg.sinal, v: sg.sinal || (sg.aviso || "abra o cliente no AutoISP") },
      { t: "Telefone", ok: !!tel, v: tel || "não achei no log" },
      { t: "Endereço", ok: !!end, v: end ? (endLog ? end : end + " (do cadastro)") : "não achei no log; abra o cadastro do cliente" },
      { t: "Maps", ok: !!maps, v: coordenadaTecnico() ? "coordenada do técnico" : maps ? "link pronto" : "depende do endereço" },
      { t: "Técnico", ok: !!end && TECNICO.ok, v: end ? (TECNICO.linha || "consultando…") : "depende do endereço" },
      {
        t: "Equip.", ok: !!(equip.roteador && equip.onu),
        v: equip.roteador || equip.onu ? `${equip.roteador || "?"} / ${equip.onu || "?"}`
          : (equip.tags.length ? "tags: " + equip.tags.join(", ") : "tags não encontradas"),
      },
      { t: "Desde", ok: !!desde, v: desde || "abra o histórico" },
      { t: "Conexão", ok: fresh(c.sess), v: fresh(c.sess) ? `${c.sess.rows.length} sessões` : "lido ao gerar" },
    ];
  }
  // Recursos ligados/desligados nas configurações do popup (padrão: tudo ligado)
  let CFG = {};
  window.addEventListener("etecc-cfg", (ev) => {
    try { CFG = JSON.parse(ev.detail || "null") || {}; } catch (e) { CFG = {}; }
  });
  // Cor do checklist (escolhida no popup; chega pela ponte, mk-bridge.js)
  let TEMA = "suporte";
  window.addEventListener("etecc-tema", (ev) => {
    try { TEMA = JSON.parse(ev.detail || '"suporte"') || "suporte"; } catch (e) {}
  });

  // O desenho (caixa, cores, arrastar, minimizar) está em checklist-ui.js, compartilhado com o AutoISP
  // posição/tamanho/minimizado compartilhados com os outros sites: a ponte guarda em chrome.storage "ckPos"
  const ck = EteccCK.criar({
    id: "etecc-checklist", posKey: "etecc_ck_pos",
    aoGravar: (p) => { try { window.dispatchEvent(new CustomEvent("etecc-ckpos-set", { detail: JSON.stringify(p) })); } catch (e) {} },
  });
  window.addEventListener("etecc-ckpos", (ev) => {
    try { ck.definirPref(JSON.parse(ev.detail || "null")); } catch (e) {}
  });
  function atualizarChecklist() {
    let doc;
    try { doc = window.top.frames[0].document; if (!doc.body) return; } catch (e) { return; }
    ck.render(doc, CFG.ckMk === false ? null : itensChecklist(), TEMA); // null = esconde
  }

  // ---------- coleta (usa o que já foi visto; busca só o que faltar) ----------
  async function ensureHistFrame(report) {
    let F = findHistFrame();
    if (F) return F;
    report("Abrindo histórico da conexão…");
    let hb = null;
    for (const f of allFrames(window.top)) {
      try { const b = byTitle(f.document, "Histórico da conexão"); if (b) { hb = b; break; } } catch (e) {}
    }
    if (!hb) throw new Error("Abra primeiro o atendimento do cliente.");
    hb.click();
    for (let i = 0; i < 40 && !F; i++) { await sleep(250); F = findHistFrame(); }
    if (!F) throw new Error("Não consegui abrir o Histórico da conexão.");
    await sleep(800);
    return F;
  }

  // Última O.S. válida desta conexão. Sem conseguir ler, deixa em branco (não afirma "Não").
  async function lerHistoricoOS(F, report) {
    try {
      report("Lendo as O.S. anteriores…");
      const ehListaOS = (h) => h.includes("Tipo de O.S.");
      await clickAndRead(F, "Relação de ordens de serviço", ehListaOS);
      const g = findGrid(F, ehListaOS);
      if (!g) throw new Error("lista não carregou");
      const escolhida = window.EteccMkOS.escolherOS(window.EteccMkOS.linhasDaGrade(g));
      if (!escolhida) return { recente: "Não" };
      const base = { recente: "Sim", tipo: escolhida.tipo }; // a data é a do fechamento, lida dentro da O.S.
      try {
        report("Lendo o encerramento da O.S. " + escolhida.codigo + "…");
        const dona = allFrames(window.top).find((w) => { try { return w.webix && w.webix.$$(g.config.id) === g; } catch (e) { return false; } });
        const lido = await window.EteccMkOS.lerEncerramento(window.top, dona, g, escolhida);
        base.encerramento = lido.texto;
        base.data = lido.data;
      } catch (e) {
        console.warn("[O.S. Rápido] encerramento:", e);
        report("Não consegui ler o encerramento; preencha à mão.");
      }
      return base;
    } catch (e) {
      console.warn("[O.S. Rápido] histórico de O.S.:", e);
      report("Não consegui ler as O.S. anteriores.");
      return {};
    }
  }

  async function collect(report) {
    const F = await ensureHistFrame(report);
    const key = clientKey() || "(sem nome)";
    const c = entry(key);
    const equip = readEquipamentos();
    report("Consultando o cadastro pela API…");
    await buscarApi(clientKey()); // nunca falha: sem API, segue só com a tela
    const telefone = telefoneAtual();
    const clienteDesde = readCadastro(F) || c.cadastro || apiDoCliente().clienteDesde || "";

    // Sessões de conexão (histórico de quedas)
    let sessRows;
    if (fresh(c.sess)) { report("Histórico de conexão: já visto ✔"); sessRows = c.sess.rows; }
    else {
      report("Lendo histórico de conexão…");
      sessRows = await clickAndRead(F, "Últimas 10 sessões", isSess);
      if (sessRows.length) c.sess = { rows: sessRows, t: Date.now(), grid: null };
    }
    const quedas = sessRows
      .map((s) => ({ ini: parseDate(s.start), fim: parseDate(s.stop), motivo: s.stop_info || "" }))
      .filter((s) => s.ini)
      .sort((a, b) => b.ini - a.ini)
      .map((s) => ({ inicio: fmtDTS(s.ini), fim: s.fim ? fmtDTS(s.fim) : "", motivo: s.motivo }));

    // desligado no popup: nem abre a lista de O.S.
    const historico = CFG.histOS === false ? null : await lerHistoricoOS(F, report);

    return { historico, clienteDesde, telefone, roteador: equip.roteador, onu: equip.onu, quedas, maps: linkMaps() };
  }

  // ---------- sinal da fibra (lido no AutoISP pelo autoisp.js) ----------
  const SINAL_MAX_AGE = 30 * 60 * 1000;
  const normNome = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);
  function mesmoCliente(a, b) {
    const x = normNome(a), y = normNome(b);
    if (!x.length || !y.length) return null; // não deu para comparar
    return x[0] === y[0] && x[x.length - 1] === y[y.length - 1];
  }
  // Devolve { sinal, aviso }. Só usa o sinal se for recente e (quando dá para conferir) do mesmo cliente.
  // Primeiro o que a extensão consultou no AutoISP; a leitura da tela do AutoISP fica de reserva.
  function escolherSinal(tela, clienteMK) {
    const api = AUTOISP_API && mesmoCliente(AUTOISP_API.nome, clienteMK) && Date.now() - AUTOISP_API.t <= SINAL_MAX_AGE ? AUTOISP_API : null;
    if (api && (api.sinal || api.status)) return escolherSinalTela(api, clienteMK);
    const daTela = escolherSinalTela(tela, clienteMK);
    return daTela.sinal || !api ? daTela : { sinal: "", aviso: api.aviso };
  }
  function escolherSinalTela(a, clienteMK) {
    if (!a || (!a.sinal && !a.status)) return { sinal: "", aviso: "Sinal: abra o cliente no AutoISP para preencher" };
    if (Date.now() - a.t > SINAL_MAX_AGE) return { sinal: "", aviso: "Sinal do AutoISP desatualizado (>30 min); reabra o cliente lá" };
    const igual = mesmoCliente(a.nome, clienteMK);
    if (igual === false) return { sinal: "", aviso: `Sinal ignorado: AutoISP está em outro cliente (${a.nome})` };
    // status "LOS" / "Sem energia" (lido no AutoISP) vem antes; se houver dBm junto, vai depois
    const texto = a.status ? (a.sinal ? `${a.status} · ${a.sinal}` : a.status) : a.sinal;
    return { sinal: texto, aviso: igual === null ? "Sinal preenchido, mas não consegui conferir o nome do cliente" : "" };
  }

  let AUTOISP_API = null;
  window.addEventListener("etecc-autoisp-api", (ev) => {
    try { AUTOISP_API = JSON.parse(ev.detail || "null"); } catch (e) { AUTOISP_API = null; }
  });

  // dado do AutoISP enviado pela ponte (mk-bridge.js)
  let AUTOISP = null;
  window.addEventListener("etecc-autoisp", (ev) => {
    try { AUTOISP = JSON.parse(ev.detail || "null"); } catch (e) { AUTOISP = null; }
  });

  // ---------- texto da O.S. ----------
  function buildTexto(d, atendente) {
    const quedas = (d.quedas || []).map((q) => `${q.inicio}\t${q.fim}\t${q.motivo}`).join("\n");
    const L = [];
    L.push("=== AGENDAMENTO ===");
    L.push(`DATA: ${fmtDate(new Date())}`);
    L.push(`PERÍODO: ${PERIODO_PADRAO}`);
    L.push("");
    L.push("=== INFORMAÇÕES DO CLIENTE ===");
    L.push(`Roteador: ${d.roteador || ""}`);
    L.push(`ONU: ${d.onu || ""}`);
    L.push(`Contato: ${d.telefone || ""}`);
    L.push(`Cliente desde: ${d.clienteDesde || ""}`);
    L.push(`Link do Maps: ${d.maps || ""}`);
    L.push("");
    L.push("=== DETALHES DA SOLICITAÇÃO ===");
    L.push("");
    L.push("");
    L.push("=== INFORMAÇÕES TÉCNICAS ===");
    L.push(`Sinal/Status: ${d.sinal || ""}`);
    L.push("Histórico:");
    if (quedas) L.push(quedas);
    L.push("");
    L.push("");
    // null = busca desligada no popup (sem o bloco); {} = não deu para ler (campos em branco para preencher)
    if (d.historico !== null) {
      L.push("=== HISTÓRICO ===");
      const h = d.historico || {};
      const linha = (rotulo, valor) => L.push(valor ? `${rotulo}: ${valor}` : `${rotulo}:`);
      linha("Recente Suporte/OS", h.recente);
      if (h.recente !== "Não") {
        linha("Tipo", h.tipo);
        linha("Data", h.data);
        linha("Encerramento", h.encerramento);
      }
      L.push("");
    }
    L.push("=== ATENDIMENTO ===");
    L.push(`Atendente: ${atendente || ""}`);
    L.push("Autorização por Exceção: Não");
    return L.join("\n");
  }

  // ---------- ponte com o popup (via mk-bridge.js) ----------
  function emit(id, type, payload) {
    window.dispatchEvent(new CustomEvent("etecc-resp", { detail: JSON.stringify({ id, type, payload }) }));
  }
  function estado() {
    if (!findAtendFrame()) return { aberto: false };
    const c = CACHE[clientKey()] || {};
    return { aberto: true, sess: !!fresh(c.sess), endereco: enderecoAtual() };
  }
  let gerando = false;
  window.addEventListener("etecc-gerar", async (ev) => {
    let req = {};
    try { req = JSON.parse(ev.detail || "{}"); } catch (e) {}
    if (gerando) return;
    gerando = true;
    try {
      const d = await collect((s) => emit(req.id, "status", s));
      const sg = escolherSinal(req.autoisp, clientKey());
      d.sinal = sg.sinal;
      emit(req.id, "cliente", clientKey() || "");
      if (sg.aviso) emit(req.id, "status", sg.aviso);
      emit(req.id, "result", buildTexto(d, req.atendente));
    } catch (e) {
      console.error("[O.S. Rápido]", e);
      emit(req.id, "error", e.message);
    } finally { gerando = false; }
  });
  window.addEventListener("etecc-estado", (ev) => {
    let req = {};
    try { req = JSON.parse(ev.detail || "{}"); } catch (e) {}
    emit(req.id, "estado", estado());
  });

  window.__etecc_buildTexto = buildTexto; // depuração
  window.__etecc_dbg = { enderecoAtual, linkMaps, readEnderecoCadastro };
})();
