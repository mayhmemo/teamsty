# Teamsty: coelho na abertura do Teams (design curto)

## Intenção

Enquanto o Teams carrega, ele mostra a própria logo animada (`.logo-wrapper > .logo-container`, seis camadas `.logo-layer`). O Teamsty troca essa logo pelo coelho animado no estilo das figurinhas do Telegram, com uma opção para desligar. *(do usuário)*

## Decisões

- **Animação:** a variante B aprovada na prévia (`preview-b.html`). O coelho morde a cenoura três vezes, com boca aberta, dentes e o pedaço mordido sumindo; mastiga de olhos felizes; engole a última parte. No fim lambe os lábios com a boca fechada (😋) e pisca. O ciclo dura 4,8 s e se repete até o Teams terminar de carregar. *(do usuário)*
- **Rig, não remendo:** bocas de substituição (fechada e mordendo) e camadas.
  - Cavidade e lábio de baixo ficam atrás; cenoura e língua no meio; lábio de cima e dentes na frente.
  - Os recortes (clip paths) impedem que algo atravesse o lábio.
  - As orelhas são peças próprias que giram pela base. *(do usuário: "mais profissional")*
- **Onde roda:** no lado da página do Teamsty (`app/teamsty/page/splash.js`), montado pelo `init` da página quando chega a resposta do `hello`, com o observador compartilhado.
  - Não é plugin, porque plugins chegam tarde demais e não valem no modo seguro.
  - O coelho aparece também no modo seguro: é só visual. *(minha decisão)*
- **Substituição sem quebrar o Teams:**
  - as camadas do Teams ficam ocultas por `visibility: hidden`, sem ser removidas, porque o script do Teams pode usá-las;
  - o SVG do coelho entra por cima, dentro do `.logo-container`;
  - quando o Teams tira a tela de carregamento, o coelho sai junto.
  - Se a estrutura mudar ou algo falhar, fica a logo do Teams.
  - O Teams empilha duas cópias da tela de carregamento no mesmo lugar e mostra a segunda alguns segundos depois. Cada coelho tem os próprios ids de recorte e todos seguem o relógio do primeiro que começou, então as cópias ficam em sincronia e parecem um coelho só. *(medido no app, 2026-12-03)*
  - O SVG é montado com `createElementNS`, sem `innerHTML`, por causa de Trusted Types. Classes, ids e animações levam prefixo (`tsy-`, `teamsty-`) para não colidir com o CSS do Teams. *(minha decisão)*
- **Reduzir movimento:** com `prefers-reduced-motion: reduce`, o coelho fica parado, com a boca fechada e sem cenoura. *(minha decisão)*
- **Opção:**
  - um cartão "Animação de abertura" na aba Temas, ligado por padrão;
  - gravado em `general.splash` no store do Teamsty, onde só `false` desliga;
  - o `hello` passa a devolver `splash`;
  - vale na próxima vez que o Teams carregar. *(proposta minha, aceita pelo usuário)*
- **Ícone do cartão:** "Sparkle" do Fluent System Icons (MIT), como os outros. *(minha decisão)*

## Abordagens consideradas

| Abordagem | Troca | Escolha |
|---|---|---|
| **A. Módulo do núcleo na página, depois do `hello`** | Reaproveita a resposta que a página já espera; nenhum hook novo no upstream | **Escolhida** |
| B. Plugin oficial | Chega depois do `hello` e some no modo seguro | Descartada |
| C. Hook novo no preload, antes do DOMContentLoaded | Troca mais cedo, mas mexe em mais um ponto do upstream; a logo do Teams só aparece por alguns ms antes do `hello` | Descartada |

## Fora do escopo

Trocar outras telas de carregamento do Teams (reunião, troca de conta) e animar o ícone da barra.
