// Redimensionar a tela. No popup da barra do navegador: alça no canto inferior esquerdo (o navegador
// prende o popup pela direita e limita a 800x600). Na janela própria o redimensionamento é o do sistema.
(function () {
  "use strict";
  const alca = $("alca"), corpo = document.body, principal = document.querySelector("main");
  const entre = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));

  if (EH_JANELA) {
    corpo.classList.add("janela");
    let espera;
    window.addEventListener("resize", () => {
      clearTimeout(espera);
      espera = setTimeout(() => store.set({ janelaTam: { w: window.outerWidth, h: window.outerHeight } }), 300);
    });
    return;
  }

  alca.classList.remove("hide");
  $("soltar").classList.remove("hide");
  let tam = null;
  function aplicar(t) {
    tam = t && t.w ? { w: entre(t.w, 380, 800), h: entre(t.h, 320, 600) } : null;
    corpo.style.width = tam ? tam.w + "px" : "";
    principal.style.height = tam ? tam.h - document.querySelector(".topbar").offsetHeight + "px" : "";
    corpo.classList.toggle("dimensionado", !!tam);
    if (tam) corpo.style.setProperty("--alt", tam.h + "px");
  }
  store.get(["popupTam"]).then((s) => aplicar(s.popupTam));

  alca.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    const x = ev.screenX, y = ev.screenY, w = corpo.offsetWidth, h = corpo.offsetHeight;
    alca.setPointerCapture(ev.pointerId);
    const mover = (e) => aplicar({ w: w + x - e.screenX, h: h + e.screenY - y });
    const soltar = () => {
      alca.removeEventListener("pointermove", mover);
      store.set({ popupTam: tam });
    };
    alca.addEventListener("pointermove", mover);
    alca.addEventListener("pointerup", soltar, { once: true });
    alca.addEventListener("pointercancel", soltar, { once: true });
  });
  alca.addEventListener("dblclick", () => { aplicar(null); store.set({ popupTam: null }); }); // volta ao padrão

  // abre em janela própria levando o que está na tela
  $("soltar").addEventListener("click", async () => {
    if (!hasChrome || !chrome.windows) return;
    const id = "j" + Date.now();
    const s = await store.get(["osForm_main", "janelaTam", "osJanelas"]);
    await store.set({ ["osJan_" + id]: { ...minhaAba, id }, ["osForm_" + id]: s.osForm_main || {} });
    const t = s.janelaTam || { w: 520, h: 760 };
    chrome.windows.create({ url: chrome.runtime.getURL("popup.html?aba=" + id), type: "popup", width: t.w, height: t.h }, (j) => {
      if (j) store.set({ osJanelas: [...(s.osJanelas || []), { id, win: j.id }] }).then(() => window.close());
    });
  });
})();
