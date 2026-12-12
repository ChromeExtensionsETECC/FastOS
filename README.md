<p align="center">
  <img src="docs/img/logo-fundo-preto.png" alt="Logo O.S. Rápido" width="160" style="border-radius:24px">
</p>

# O.S. Rápido · Suporte Interno

Extensão de navegador que **monta o texto da O.S. sozinha** a partir do atendimento aberto no MK, mostra **qual técnico atende o endereço do cliente** (escala do dia) e envia os dados ao Service Desk.

![Versão](https://img.shields.io/badge/vers%C3%A3o-0.17.0-E4002B)
![Manifest](https://img.shields.io/badge/Manifest-V3-830016)
![Navegadores](https://img.shields.io/badge/Chromium%20%7C%20Firefox%20128%2B-000000)

## Stack

![JavaScript](https://img.shields.io/badge/JavaScript-ES2020-F7DF1E?logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![Chrome Extension](https://img.shields.io/badge/Chrome%20Extension-MV3-4285F4?logo=googlechrome&logoColor=white)
![Firefox Add-on](https://img.shields.io/badge/Firefox%20Add--on-WebExtensions-FF7139?logo=firefoxbrowser&logoColor=white)
![PowerShell](https://img.shields.io/badge/PowerShell-empacotamento-5391FE?logo=powershell&logoColor=white)
![Git](https://img.shields.io/badge/Git-F05032?logo=git&logoColor=white)
![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)

Sem dependências nem etapa de build: JavaScript puro, HTML e CSS (SVG inline para os ícones). Usa `chrome.storage`, `chrome.commands` e content scripts. A integração com o Service Desk e a leitura da escala usam Firestore, Nominatim (OpenStreetMap), Google Maps e a API do GitHub (atualização).

## IAs utilizadas

![Claude](https://img.shields.io/badge/Claude-Anthropic-D97757?logo=anthropic&logoColor=white)
![Claude Code](https://img.shields.io/badge/Claude%20Code-CLI%20%2F%20Desktop-191919?logo=anthropic&logoColor=white)
![Claude Sonnet 5.5](https://img.shields.io/badge/Modelo-Claude%20Sonnet%205.5-D97757)

- **Claude Code (Claude Sonnet 5.5)**: redesenho visual do popup com o Design System do Suporte Interno (barra superior, ícones, tema, cartões de cor, seções recolhíveis) e geração dos pacotes.

## Design System

Cores da marca: vermelho `#E4002B`, vinho `#830016`, preto `#000000` e off-white `#F7F6F2`. O tema **Suporte Interno** é o padrão do popup e do checklist.

## Instalação (passo a passo)

### Opção A · Chrome, Edge, Brave, Opera, Vivaldi (recomendado)

1. Baixe o repositório: **Code > Download ZIP** no GitHub (ou `git clone https://github.com/ChromeExtensionsETECC/FastOS.git`) e extraia em uma pasta **fixa**, que não vá ser apagada ou movida.
2. Abra a página de extensões do navegador:

   | Navegador | Endereço |
   |---|---|
   | Google Chrome | `chrome://extensions` |
   | Microsoft Edge | `edge://extensions` |
   | Brave | `brave://extensions` |
   | Opera / Opera GX | `opera://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Ative o **Modo do desenvolvedor** (canto da página).
4. Clique em **Carregar sem compactação** e escolha a pasta `extensao` (ou `dist/chromium`).
5. Fixe o ícone na barra do navegador (no Opera, pelo cubo de extensões).
6. Recarregue a aba do MK (`F5`) e abra um atendimento: o checklist aparece no canto da tela.

Requisito: motor Chromium 111 ou mais novo.

### Opção B · Firefox 128 ou mais novo

1. Use a pasta `dist/firefox` (já gerada neste repositório).
2. Abra `about:debugging#/runtime/this-firefox`.
3. Clique em **Carregar extensão temporária…** e escolha `dist/firefox/manifest.json`.
4. Em `about:addons` > O.S. Rápido > **Permissões**, conceda o acesso aos sites.

A carga temporária some ao fechar o Firefox. Para instalação permanente é preciso extensão assinada (addons.mozilla.org, como "não listada") ou o Firefox Developer Edition/Nightly. Safari não é compatível sem converter o projeto no Xcode.

## Como usar

1. Abra o atendimento no MK: a extensão lê em segundo plano e mostra o checklist.
2. Clique no ícone (ou `Alt+Shift+O`) e em **Gerar O.S.**: o texto sai pronto e já copiado.
3. Na aba **Rota**, busque por região, bairro ou cidade para ver o técnico da escala.
4. Na engrenagem: cor do checklist, atalho, texto do relato, recursos liga/desliga e atualização.

Detalhes e prints em [docs/OS-Rapido.md](docs/OS-Rapido.md) e [LEIA-ME.md](LEIA-ME.md).

## Atualização

Na engrenagem > **Atualização**, o botão abre a página que baixa a versão mais nova do repositório e grava por cima da pasta da extensão (escolhida uma vez). Funciona com a extensão instalada por **Carregar sem compactação**. Para uma atualização ser oferecida, a versão no `extensao/manifest.json` do GitHub precisa ser maior que a instalada.

## Gerar os pacotes (`dist`)

```powershell
powershell -ExecutionPolicy Bypass -File .\empacotar.ps1
```

Gera `dist/chromium` e `dist/firefox` e os respectivos `.zip` (`os-rapido-chromium.zip`, `os-rapido-firefox.zip`). O código-fonte fica em `extensao/`.

## Estrutura

```
extensao/   código-fonte (popup, checklist, content scripts, background)
dist/       pacotes gerados pelo empacotar.ps1
docs/       documentação e prints
empacotar.ps1
```
