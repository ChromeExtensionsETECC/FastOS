// Mundo da página, em todos os frames do MK, antes de tudo.
// Observa a chave que o PRÓPRIO MK envia para a API dele (workspace-api) e a guarda na memória da aba.
// Não gera chave nova, não grava em disco e não muda nenhum pedido.
(function () {
  "use strict";
  const abrir = XMLHttpRequest.prototype.open;
  const cabecalho = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (metodo, url) {
    this.__eteccApi = /(^|\/)workspace-api\//.test(String(url));
    return abrir.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (nome, valor) {
    if (this.__eteccApi && /^authorization$/i.test(nome) && valor) {
      try { window.top.__eteccMkToken = String(valor); } catch (e) {}
    }
    return cabecalho.apply(this, arguments);
  };
})();
