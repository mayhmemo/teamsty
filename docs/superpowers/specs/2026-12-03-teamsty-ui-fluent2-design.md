# Teamsty: janela no padrão Fluent 2 (design curto)

## Intenção

A janela do Teamsty (`app/teamsty/settings-ui/`) deve parecer parte do Microsoft Teams: mesmo design system (Fluent 2, tema Teams), mesma navegação das Configurações do Teams. Hoje ela tem identidade própria (violeta `#6b4ce6`, rosa nos interruptores, abas em pílula, cantos de 12px). A spec (§9) deixava o visual a critério do builder; o usuário decidiu: seguir o Teams.

## Objetivos

- Cores, tipografia, raios, sombras e estados (hover, pressionado, foco, desabilitado) com os valores do tema Teams do Fluent 2, em claro e escuro, seguindo o sistema (`prefers-color-scheme`).
- Navegação lateral à esquerda, como nas Configurações do Teams: item com ícone + texto, item ativo com fundo neutro e barra da cor da marca à esquerda.
- Componentes no padrão Fluent: interruptor, botão primário / secundário / sutil, botão só de ícone, campo de texto e select (sublinhado da marca no foco), área de texto, selo (badge), cartão/lista, barra de mensagem (modo seguro, erros).
- Ícones do Fluent System Icons (MIT), como SVG inline, só onde ajudam: navegação, subir/descer/remover tema, abrir pasta, recarregar, copiar, voltar.

## Não-objetivos

- Busca na aba Plugins (fica para depois, decisão do usuário).
- Mudar o fluxo ou o texto das telas, os ids do HTML, o IPC ou o preload.
- O painel próprio de cada plugin (iframe), os diálogos nativos de confirmação e o botão injetado na barra do Teams.

## Anti-objetivos

- Qualquer dependência nova, etapa de build ou arquivo do upstream alterado.
- Afrouxar a CSP da janela (`style-src 'self'`, sem estilo inline em `<style>`; SVG inline no HTML/DOM é permitido).
- Piorar acessibilidade: o foco visível, os papéis ARIA e a navegação por teclado continuam.

## Abordagens consideradas

| Abordagem | Troca | Escolha |
|---|---|---|
| **A. CSS à mão com os tokens do Fluent 2** | Fidelidade alta, nada de dependência; o comportamento dos componentes continua nosso | **Escolhida** pelo usuário |
| B. `@fluentui/web-components` (vendor) | Componentes oficiais, mas reescreve o `app.js` e põe ~centenas de KB de terceiros no repositório | Descartada |
| C. React + Fluent UI React v9 | O que o Teams usa, mas exige reescrever a janela e criar build | Descartada |

## Decisões

- **Tokens** como variáveis CSS com os nomes do Fluent (`--colorBrandBackground`, `--colorNeutralForeground1`, `--borderRadiusMedium`…), valores do `teamsLightTheme` / `teamsDarkTheme`. Marca `#5B5FC7` no claro. *(do usuário: seguir o Teams)*
- **Tipografia:** pilha `"Segoe UI", "Segoe UI Web (West European)", system-ui, …`; rampa do Fluent (body1 14/20, caption1 12/16, subtitle2 16/22 semibold, title3 20/28 semibold para o título da seção). *(minha decisão)*
- **Layout:** coluna de navegação fixa (~220px) com o logo do Teamsty pequeno e o nome no topo; conteúdo à direita com o título da seção (title3) e largura máxima ~720px. Abaixo de ~560px a navegação vira só ícones. *(minha decisão: logo fica, resto segue o Teams)*
- **Navegação por teclado:** as abas viram lista vertical (`aria-orientation="vertical"`), setas para cima/baixo navegam; esquerda/direita continuam funcionando. *(minha decisão)*
- **Modo seguro e erros** viram barra de mensagem Fluent (aviso / erro), com ícone. *(minha decisão)*
- **Selos:** "Oficial" neutro; "Não revisado" com as cores de aviso do Fluent (não o rosa). *(minha decisão)*
- A janela continua 860×640.

## Fica para o builder

Valores exatos de cada token e estado (tirados do Fluent 2 / `@fluentui/tokens`), quais ícones exatos do Fluent System Icons, a marcação mínima a acrescentar no HTML e no `el()` do `app.js` para ícones e títulos de seção. Testes existentes (`teamstyWindow`, `teamstyPanelHost`, `teamstySeams`) seguem verdes; a conferência visual é manual, no app empacotado, em claro e escuro.

## Revisão após a conferência (2026-12-03)

O usuário mandou a captura da tela de Configurações do Teams como referência. A janela passa a seguir aquele layout: cabeçalho no topo de cada coluna, navegação compacta com o item ativo em fundo + borda (sem barra lateral) e "Sobre" no rodapé, conteúdo em cartões com borda (ícone, título, descrição) e linhas texto à esquerda / controle à direita, interruptor com o estado em texto ("Ligado"/"Desligado"). Detalhes na Task 5 do plano.
