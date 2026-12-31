// Seletor do tipo de O.S. (na aba "O.S.") e formulário dos tipos além da Geral.
// Campos, validação e textos ficam em os-tipos.js; aqui é só a tela. Usa as globais do popup.js.
(function () {
  "use strict";
  const CHAVE = "osForm_" + JAN_ID;
  const aba = $("abaOS"), menu = $("tipoMenu"), caixa = $("osTipo");
  let atual = "geral";
  let rascunhos = {}; // tipo -> dados digitados

  const nomeDe = (t) => (t === "geral" ? "O.S. Geral" : OsTipos.TIPOS[t].nome);
  const dados = () => rascunhos[atual];
  const guardar = () => store.set({ [CHAVE]: { tipo: atual, rascunhos } });
  const mexido = (t) => {
    const ini = OsTipos.dadosIniciais(t);
    return !!rascunhos[t] && Object.keys(ini).some((k) => rascunhos[t][k] !== ini[k]);
  };
  const el = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  };

  // ---------- menu de tipos ----------
  const abrirMenu = (sim) => {
    menu.classList.toggle("hide", !sim);
    aba.setAttribute("aria-expanded", String(sim));
  };
  for (const t of ["geral", ...Object.keys(OsTipos.TIPOS)]) {
    const b = el("button", "", nomeDe(t));
    b.type = "button";
    b.dataset.tipo = t;
    b.setAttribute("role", "menuitem");
    b.addEventListener("click", () => { abrirMenu(false); escolher(t); guardar(); aba.focus(); });
    menu.appendChild(b);
  }
  // captura: roda antes de o popup.js trocar de view. Vindo da Rota só volta para a O.S.; já na O.S. abre a lista.
  aba.addEventListener("click", () => abrirMenu(!$("view-os").classList.contains("hide") && menu.classList.contains("hide")), true);
  document.addEventListener("click", (ev) => { if (!ev.target.closest(".tipo-wrap")) abrirMenu(false); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") abrirMenu(false); });

  function escolher(t) {
    atual = t !== "geral" && OsTipos.TIPOS[t] ? t : "geral";
    $("tipoNome").textContent = nomeDe(atual);
    menu.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tipo === atual));
    $("osGeral").classList.toggle("hide", atual !== "geral");
    $("atendenteBox").classList.toggle("hide", atual !== "geral"); // nos outros tipos vale o nome já salvo
    caixa.classList.toggle("hide", atual === "geral");
    if (atual !== "geral") desenhar();
  }

  // ---------- formulário ----------
  const esconderSaida = () => { for (const id of ["tSaida", "tAcoes", "tPonto"]) $(id).classList.add("hide"); };
  let linhas = []; // [campo, elemento] para mostrar/esconder conforme as respostas
  function mudou(k, v) {
    const d = dados();
    d[k] = v;
    // mesma regra do Service Desk: Smart-Pré no roteador marca a ONU também
    if (v === "Smart-Pré" && (k === "roteador" || k === "roteadorPrincipal")) {
      const onu = k === "roteador" ? "onu" : "onuPrincipal";
      d[onu] = v;
      marcarBotoes(onu);
    }
    for (const [f, linha] of linhas) {
      linha.classList.toggle("hide", !!f.se && !f.se(d));
      if (f.k === k) linha.classList.remove("falta");
    }
    if (!(OsTipos.TIPOS[atual].ponto || []).some((f) => f.k === k)) esconderSaida(); // o texto mostrado deixou de valer
    $("tStatus").textContent = "";
    guardar();
  }
  const marcarBotoes = (k) => caixa.querySelectorAll(`[data-k="${k}"] button`).forEach((b) => b.classList.toggle("on", b.dataset.v === dados()[k]));

  function campo(f) {
    const d = dados();
    const linha = el("div", "campo");
    linha.dataset.k = f.k;
    if (f.tipo === "check") {
      const rot = el("label", "cfg-chk");
      const ck = el("input");
      ck.type = "checkbox";
      ck.checked = !!d[f.k];
      ck.addEventListener("change", () => mudou(f.k, ck.checked));
      rot.append(ck, " " + f.rotulo);
      linha.appendChild(rot);
    } else {
      const rot = el("label", "", f.rotulo + (f.r ? " *" : ""));
      rot.htmlFor = "t_" + f.k;
      linha.appendChild(rot);
      if (f.tipo === "botoes") {
        const grupo = el("div", "opcoes");
        for (const o of f.o) {
          const b = el("button", d[f.k] === o ? "on" : "", o);
          b.type = "button";
          b.dataset.v = o;
          b.addEventListener("click", () => { mudou(f.k, o); marcarBotoes(f.k); });
          grupo.appendChild(b);
        }
        linha.appendChild(grupo);
      } else {
        let inp;
        if (f.tipo === "lista") {
          inp = el("select");
          for (const o of ["", ...f.o]) { const op = el("option", "", o || "Selecione…"); op.value = o; inp.appendChild(op); }
        } else if (f.tipo === "area") {
          inp = el("textarea", "curta");
        } else {
          inp = el("input");
          inp.type = f.tipo === "data" ? "date" : "text";
          inp.placeholder = f.dica || "";
          inp.autocomplete = "off";
        }
        if (f.tipo === "area") inp.placeholder = f.dica || "";
        inp.id = "t_" + f.k;
        inp.value = d[f.k];
        inp.addEventListener("input", () => mudou(f.k, inp.value));
        if (f.norma) inp.addEventListener("change", () => { inp.value = OsTipos[f.norma](inp.value); mudou(f.k, inp.value); });
        linha.appendChild(inp);
      }
    }
    linha.classList.toggle("hide", !!f.se && !f.se(d));
    linhas.push([f, linha]);
    return linha;
  }

  function desenhar() {
    const ini = OsTipos.dadosIniciais(atual);
    rascunhos[atual] = { ...ini, ...(rascunhos[atual] || {}) };
    linhas = [];
    const form = $("tCampos"), ponto = $("tPontoCampos");
    form.replaceChildren(...OsTipos.TIPOS[atual].campos.map(campo));
    ponto.replaceChildren(...(OsTipos.TIPOS[atual].ponto || []).map(campo));
    esconderSaida();
    $("tStatus").textContent = "";
    $("tErro").textContent = "";
  }

  const marcarFaltas = (rotulos) => {
    for (const [f, linha] of linhas) linha.classList.toggle("falta", rotulos.includes(f.rotulo) && (!f.se || f.se(dados())));
  };
  const copiar = async () => {
    const saida = $("tSaida");
    try { await navigator.clipboard.writeText(saida.value); }
    catch (e) { saida.select(); document.execCommand("copy"); }
  };
  async function entregar(t) {
    $("tSaida").value = t;
    $("tSaida").classList.remove("hide");
    $("tAcoes").classList.remove("hide");
    await copiar();
  }
  function avisar(falta) {
    marcarFaltas(falta);
    $("tStatus").textContent = "";
    $("tErro").textContent = "Falta: " + falta.map((f) => (f === "Atendente" ? "Atendente (preencha na O.S. Geral)" : f)).join(", ") + ".";
  }

  // texto da O.S. Geral lido no MK, só para aproveitar os dados do cliente
  function lerMk() {
    return new Promise((res) => {
      if (!port) return res({ geral: "", falha: "Sem atendimento do MK nesta aba." });
      gerar.disabled = true; // uma leitura do MK por vez
      capturaMk = {
        status: (s) => { $("tStatus").textContent = s; },
        fim: (geral, falha) => { gerar.disabled = !port; res({ geral: geral || "", falha }); },
      };
      store.get(["autoisp"]).then((s) => {
        port.postMessage({ type: "estado" }); // atualiza o endereço do atendimento antes do resultado
        port.postMessage({ type: "gerar", atendente: nome.value.trim(), autoisp: s.autoisp || null });
      });
    });
  }

  let gerado = null; // dados usados na última O.S., para a segunda (ponto adicional)
  $("tGerar").addEventListener("click", async () => {
    const tipo = atual, atendente = nome.value.trim();
    const falta = OsTipos.faltando(tipo, dados(), atendente);
    if (falta.length) return avisar(falta);
    if (port && gerar.disabled) { $("tErro").textContent = "Aguarde a O.S. que está sendo gerada."; return; }
    marcarFaltas([]);
    $("tErro").textContent = "";
    $("tStatus").textContent = "Lendo o MK…";
    $("tGerar").disabled = true;
    const { geral, falha } = await lerMk();
    $("tGerar").disabled = false;
    if (atual !== tipo) return;
    const r = OsTipos.completar(tipo, dados(), geral, falha ? "" : enderecoCliente);
    gerado = r.dados;
    await entregar(OsTipos.montar(tipo, gerado, atendente));
    $("tStatus").textContent = "Pronto · copiado ✓";
    if (r.vazios.length) $("tErro").textContent = (falha ? falha + " " : "") + "Complete no texto: " + r.vazios.join(", ") + ".";
    // mudança de endereço com ponto adicional: oferece a segunda O.S.
    $("tPonto").classList.toggle("hide", !(tipo === "mud_endereco" && gerado.pontoAdicional === "Sim"));
  });
  $("tRecopiar").addEventListener("click", async () => { await copiar(); $("tStatus").textContent = "Copiado ✓"; });
  $("tCopiarPonto").addEventListener("click", async () => {
    const falta = OsTipos.faltandoPonto(dados());
    if (falta.length) return avisar(falta);
    marcarFaltas([]);
    $("tErro").textContent = "";
    await entregar(OsTipos.montarPonto({ ...gerado, ...dados() }, nome.value.trim()));
    $("tStatus").textContent = "O.S. de ponto adicional copiada ✓";
  });

  $("tLimpar").addEventListener("click", () => {
    if (mexido(atual) && !confirm("Limpar o formulário de " + nomeDe(atual) + "?")) return;
    delete rascunhos[atual];
    desenhar();
    guardar();
  });

  store.get([CHAVE]).then((s) => {
    const salvo = s[CHAVE] || {};
    rascunhos = salvo.rascunhos || {};
    // a Geral é a tela principal; só reabre em outro tipo quando há um formulário começado nele
    escolher(salvo.tipo && OsTipos.TIPOS[salvo.tipo] && mexido(salvo.tipo) ? salvo.tipo : "geral");
  });
})();
