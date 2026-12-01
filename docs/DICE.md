# Caroba Dice

Rolador de dados independente, mobile-first e multissistema. Não usa login, servidor do Grid, APIs externas ou serviços pagos. O motor não depende de React.

## Executar

No diretório raiz:

```powershell
npm install
npm run dice:build
npm run dice:start
```

Abra `http://localhost:4175` no PC ou `http://IP-DO-PC:4175` no celular na mesma rede. Para desenvolvimento, `npm run dice:dev` abre a porta 5174. O Dice funciona sem internet enquanto o servidor de arquivos local estiver disponível. A versão compilada também registra um service worker e pode reabrir offline em origens seguras (HTTPS ou localhost) após a primeira visita. O Chrome em Android não permite service worker em uma origem HTTP de IP local; sem um APK ou HTTPS confiável, fechar o servidor do PC impede a reabertura no telefone. O Dice já é independente do Grid e sua distribuição como APK pode usar os arquivos de `apps/dice/dist`.

Na primeira execução, **Clássico** já está ativo com d4, d6, d8, d10, d12, d20 e d100. Existem ainda os presets D20, Percentual e D6. A barra inferior do Dice tem **Mesa** (dados e controles), **Histórico** (rolagens persistidas e detalhes ao tocar) e **Arsenal** (atalhos de rolagens salvas). Toque num dado para rolar imediatamente. Quantidade e modificador podem ser ajustados nos botões ou digitados. O resultado mostra expressão, total e faces. Toque longo num dado abre edição e movimento; no modo de reorganização, segure e arraste. Os botões **Mover para cima/baixo** oferecem alternativa acessível.

O menu ⋮ reúne presets, edição, criação, dados personalizados, reorganização, histórico, favoritas, configurações, exportação e importação. `Adicionar dado` cria uma definição nova; **Usar dado já criado** adiciona uma referência existente a outro preset. Nome, cor, visual e ícone de cada item podem variar por preset. Alterar os lados de um item cria uma definição separada, preservando os outros presets.

No **Arsenal**, cada item salvo tem nome, ícone e até 16 linhas de dados. Toque no ícone para trocá-lo ou no desenho do dado para escolher outro tipo já criado. Cada linha possui quantidade e modificador; **Adicionar dado** combina linhas na mesma rolagem, com até 10.000 dados no total. Favoritos antigos com `NdX`, `NdX+Y` e `NdX-Y` continuam funcionando e podem ser editados nessa tela, sem `eval()`. Exemplos: `1d20+7`, `2d6+4`, `1d14000`. O histórico registra cada parte automaticamente no IndexedDB e pode ser repetido, removido ou limpo. O limite padrão é 500 entradas, ajustável de 20 a 5000 em Configurações. O navegador pode apagar dados locais quando o usuário limpa o armazenamento ou quando aplica políticas de espaço; use **Exportar presets** como backup. Configurações oferece uma solicitação opcional de armazenamento persistente quando o navegador permite.

## Resultados programados

Na aba **Dados**, abra o menu ⋮ → **Programar resultados** (ou segure um dado → **Programar resultados**) e digite a ordem das próximas rolagens daquele dado. `1, 1, 2` faz um d2 cair 1, depois 1, depois 2. Separe por vírgula, espaço ou linha; `3x1` repete o resultado três vezes. A fila é consumida uma rolagem por vez (quantidade 2 usa dois resultados) e, quando termina, o dado volta ao sorteio criptográfico. Nenhum indicador aparece na grade: a sequência só é vista dentro do próprio diálogo de programação.

A fila vale enquanto o Dice estiver aberto e apenas para o destino **Só eu**. Em **Mesa** ou **Só GM** a rolagem continua sendo sorteada pelo servidor, para não furar a validação das salas. Remover o dado do preset ou importar outro conjunto de presets limpa a fila.

## Limites técnicos

- Lados: **1 a 1.000.000.000**.
- Quantidade: **1 a 10.000** por rolagem, incluindo 100d6.
- Modificador: **-1.000.000.000 a +1.000.000.000**.
- Presets: 1000; definições: 2000; itens por preset: 2000; favoritos: 2000.
- Importação JSON: até 2 MB, com validação de esquema, IDs únicos, referências e expressões.

O gerador usa `crypto.getRandomValues()` com rejeição de valores fora do maior múltiplo do número de lados contido em 32 bits. Assim o operador módulo não introduz viés. O parser retorna um termo tipado (`kind: 'single-die-term'`); futuras formas como `2d20kh1` ou somas de termos podem ser acrescentadas como novos nós sem executar texto como código.

## Contrato público e arquivos

```ts
import { roll, rollDice, DiceEngine } from '@caroba/dice-core';

roll('2d6+4');
rollDice({ sides: 14000, quantity: 1, modifier: -20 });
const engine = new DiceEngine();
engine.roll('1d100');
```

`packages/dice-core/src/` contém motor, RNG, parser, validações, modelos, presets e importação/exportação. `DiceRepository` é o contrato de armazenamento; `apps/dice/src/storage.ts` implementa IndexedDB. Um APK pode implementar outro repositório sem mudar UI ou motor. `apps/dice/src/DieCard.tsx`, `main.tsx` e `style.css` são a interface; `public/sw.js`, manifesto e ícone dão suporte à instalação e cache offline em origem segura.

`npm run dice:build` compila o Dice. `npm run typecheck` verifica todos os módulos. `npm test` executa testes do Grid e Dice, incluindo persistência em IndexedDB simulado. Ao abrir Dados dentro de uma sala, a interface oferece Só eu, Enviar para a mesa e Só GM. Só eu permanece local; os outros destinos pedem uma rolagem autoritativa ao servidor pelo aplicativo principal, que mantém o WebSocket fora do DiceEngine. O resultado também entra no histórico local já existente. A versão independente em /dice/ continua funcionando sem sala.


## Arte dos dados 2D

![Comparação dos nove dados na mesma escala](dados-antes-depois.png)

A coluna da esquerda foi renderizada com o componente do commit `6128ae7`. A direita usa os mesmos tipos de dado e a nova paleta padrão. As duas colunas usam fundo e escala iguais.

O d4 tem uma face principal assimétrica. O d10 e o par percentil compartilham a nova malha de faces em pipa. Os sete clássicos usam uma fonte serifada, luz do alto à esquerda, borda lapidada e sombra de contato. A textura de ruído foi removida. A Mesa e o Arsenal consultam a mesma paleta para as definições padrão.

Os especiais têm uma face frontal larga. A partir de um milhão de lados, a silhueta passa de oito para dez arestas. Múltiplos exatos de milhão usam M e um bilhão usa G na gravação. O rótulo padrão do cartão mantém o valor por extenso em algarismos.

Para repetir a verificação dos componentes, execute `npm test -- apps/dice`. Para levar a versão web ao projeto Android, execute `npm run android:sync`.

### Posição dos numerais

[Comparação em larguras de 320 e 390 px](dados-numerais-mobile.png)

Cada gravação revisada referencia um polígono de `diceFlatModels.ts`. A posição parte do centroide de área, com ajustes para centralizar o desenho do número e dar folga ao traço. Os triângulos laterais frontais do d20 acomodam o 2 e o 14. A escala foi reduzida apenas no 20 central e no 3 da face estreita do d8.

### Dados 3D

O 3D é a aparência padrão para dados sem modelo configurado. No editor, escolha **2D** para trocar o estilo daquele dado ou use **Voltar ao padrão** para restaurar o 3D.

[Prévia ampliada](dados-3d-ampliados.png) · [Grade em 390 px](dados-3d-celular.png) · [Comparação lado a lado](dados-3d-comparacao.png)

Os dados d4, d6, d8, d10, d12 e d20 usam projeções de sólidos convexos, com uma gravação por face visível. O gerador calcula a posição e o tamanho de cada gravação a partir dos vértices projetados. Para atualizar as coordenadas, execute `node scripts/generate-dice-geometry-3d.mjs` na raiz.
