# Caroba RPG

O Caroba RPG reúne **Dados, Ficha, Referência, Grid e GM**. O [Caroba Dice](docs/DICE.md) é independente e abre em **http://localhost:4174/dice/**, com navegação própria entre Mesa, Histórico e Arsenal. O Grid preserva seu servidor e seu banco SQLite. A Ficha é multissistema e funciona tanto com a campanha local quanto em modo pessoal no navegador, sem sala. O modo online pela internet ainda não existe.

Mesa tática local para RPG presencial. O mestre roda o servidor no PC; os jogadores usam o navegador do celular na mesma rede. Não há contas, serviços externos nem cobrança.

## Baixar para Android

[**Baixar Caroba-RPG.apk**](https://github.com/SamuelCaroba/caroba-rpg/releases/latest/download/Caroba-RPG.apk)

O Android carrega os mapas da mesa pelo servidor do PC ao abrir a cena. Dados, Arsenal e fichas pessoais continuam disponíveis offline.

Entre no GitHub com uma conta que tenha acesso ao repositório para baixar. O link aponta para o último APK gerado com sucesso. A compilação roda nas alterações do app na `main` e também pode ser iniciada em [Actions › APK Android](https://github.com/SamuelCaroba/caroba-rpg/actions/workflows/android-apk.yml).

Essa versão usa assinatura de depuração. O Android pode exigir uma reinstalação se a assinatura do APK instalado for diferente. Nesse caso, exporte os dados locais que quiser guardar antes de desinstalar.

## Instalar e jogar

Requisitos: Node.js 24 ou mais recente, npm e um PC e celulares na mesma rede Wi-Fi.

```powershell
npm install
npm run build
npm start
```

No Windows, abra **Criar-Atalho-Caroba.cmd** uma vez. Depois, use **Abrir Caroba RPG** na Área de Trabalho. O atalho inicia ou reutiliza o servidor deste projeto e abre [o painel do mestre](http://localhost:4174/mestre). **Encerrar-Caroba.cmd** encerra o servidor. Os dados ficam em `data/caroba.sqlite`.

No Caroba, abra **RPG → Grid → Buscar servidores** e toque em **Conectar** no PC encontrado. O Caroba segue direto para a única sala aberta ou oferece uma escolha pelo nome quando há várias. Na primeira entrada como jogador, informe seu nome. O endereço manual, o QR e **Entrar com código** continuam disponíveis.

No primeiro acesso ao painel do mestre, autorize o navegador com o código temporário mostrado no iniciador ou no painel GM de um dispositivo já autorizado. Use **Criar sala** ou **Continuar sala**. Os jogadores escaneiam o QR, informam o nome e entram pelo navegador. Durante a sessão, use **RPG → Convidar jogadores** para reabrir o convite.

O painel da sala gera o endereço de rede automaticamente. Se houver mais de uma rede no PC, escolha a rede Wi-Fi no painel antes de mostrar o QR. Para diagnóstico: no Windows, `ipconfig`; no Linux, `hostname -I`; no macOS, `ipconfig getifaddr en0`. O link do jogador é `http://IP-DO-PC:4174/sala/CODIGO`. No primeiro acesso pela rede, permita o Node.js no Firewall do Windows para **redes privadas**. Redes com isolamento de clientes impedem que os celulares acessem o PC.

Para testar com vários dispositivos: entre no link em quatro celulares, ou em quatro perfis de navegador separados; cada perfil recebe identidade e token próprios. O mestre pode criar tokens extras na aba GM, escolher o **Dono** e arrastar qualquer token no mapa. Abra o mesmo link em outro navegador para observar movimentos, pings e rolagens compartilhadas em tempo real. Atualize uma página para testar recuperação da sessão sem criar outro token.

## Criar e usar fichas

No PC do mestre, abra **Ficha → Editar modelo**, dê um nome e crie seções e campos. O editor oferece 13 tipos de bloco, visibilidade e permissão de edição por campo. Reorganize pelo controle de arrastar ou pelas setas. Use **Duplicar**, **Exportar** e **Importar modelo JSON** para reutilizar modelos. Os campos e fórmulas não assumem regras de nenhum RPG.

Em **Ficha → Usar ficha**, escolha o modelo, dê um nome e crie a ficha. O dono é opcional. Com a sala aberta, escolha o jogador no campo **Dono**; isso permite que ele veja e edite os campos autorizados. Em **Token vinculado**, escolha um token da mesma campanha se quiser abrir a ficha ao selecioná-lo no Grid ou GM. Fichas e tokens também funcionam sem esse vínculo. Jogadores novos continuam recebendo token automaticamente, mas não recebem ficha automática.

Para criar uma rolagem, adicione um campo **Botão de rolagem** ao modelo e escreva, por exemplo, `1d20 + @agilidade` depois de criar um campo numérico chamado Agilidade. A referência é guardada pelo ID do campo e continua válida se ele for renomeado. Ao tocar no botão, a Ficha resolve o valor atual e abre o resultado no Caroba Dice. Na sala, escolha **Só eu**, **Enviar para a mesa** ou **Só GM**. Fora de uma sala, a rolagem permanece local. As mudanças de valores são salvas ao concluir a edição e sincronizadas com a sala.

Ao criar um modelo, escolha **Estruturada** ou **Texto livre**. A segunda opção cria fichas com título e um bloco de texto multilinha, salvo automaticamente. Na campanha, o dono e o GM podem editar; sem sala, a ficha pessoal fica no navegador. O GM também pode vincular a ficha de texto a um token. O limite por texto é 100 mil caracteres.

Na aba **Ficha**, **Pessoal** funciona sem sala, WebSocket ou servidor. Com uma sala, **Campanha** guarda uma cópia local das fichas autorizadas. Se a conexão cair, as edições ficam marcadas como pendentes e são sincronizadas ao retornar. Se o mesmo conteúdo mudou na mesa, a ficha pede que você escolha qual versão manter. Modelos, fórmulas e botões de rolagem pessoais continuam disponíveis offline; a rolagem usa o Dice local. Em Android Chrome por `http://IP-do-PC`, fechar a página e tentar reabri-la sem rede ainda está sujeito à limitação de cache da interface explicada abaixo.

Sem sala e sem mestre, **Ficha** usa IndexedDB local. Modelos e fichas pessoais persistem nesse navegador, mas não são transferidos automaticamente para o servidor; exporte o modelo JSON para reutilizá-lo em uma campanha. Os campos HP, mana, status e habilidades já existentes nos tokens do Grid permanecem lá nesta fase.

## Consultar materiais na Referência

No PC, abra **GM → Referência da campanha → Gerenciar materiais**. Escolha um PDF ou imagem, dê nome e categoria, escolha **Todos da campanha** ou **Somente GM** e salve. Em **Gerenciar** no arquivo, você pode renomear, trocar categoria/visibilidade, substituir o conteúdo, remover ou criar um **Acesso rápido**. Informe uma página ao criar o acesso de um PDF para abri-lo diretamente nela. As setas junto aos acessos rápidos mudam a ordem. Categorias novas são criadas ao digitar um nome; não há subpastas.

O jogador abre **Referência → Da campanha** e toca no material ou acesso rápido. Para guardar um arquivo, toca em **Baixar**; a interface mostra **Disponível offline ✓** e, quando o GM o substitui, **Atualização disponível**. O download é por escolha, arquivo por arquivo. O PDF abre dentro do aplicativo com páginas, número direto, zoom e pan; imagens têm zoom, pan e ajuste à tela. Esses mapas de consulta são independentes do Grid.

Em **Referência → Meus arquivos → Adicionar arquivo**, o jogador adiciona PDF ou imagem somente ao próprio navegador. **Gerenciar → + Acesso rápido** cria um atalho pessoal, com página opcional para PDF. Arquivos pessoais e atalhos nunca são enviados ao servidor. O limite é **20 MB por PDF** e **12 MB por imagem**, com imagens de até **6000 × 6000 pixels** no servidor.

As cópias baixadas continuam abrindo quando a conexão cai **enquanto o aplicativo permanece aberto**. Em `localhost` ou HTTPS, a interface também fica em cache para reabrir offline. No Android Chrome acessado por `http://IP-do-PC`, o navegador não permite Service Worker nessa origem; por isso, fechar ou recarregar a aba sem o servidor não é garantido até usarmos HTTPS ou o futuro APK. Limpar os dados do site apaga arquivos pessoais e cópias baixadas.

## Controles

- **Um dedo:** toque para selecionar; arraste um token seu para mover. Arraste área vazia para navegar no mapa.
- **Dois dedos:** pan e pinch-to-zoom. No PC, use roda do mouse para zoom.
- **Toque longo (~500 ms) em área vazia:** ping visível a todos.
- **Modo Livre:** tokens usam posições contínuas e a grade fica discreta.
- **Modo Combate:** o mestre escolhe no topo da aba GM; o servidor encaixa todos os tokens na grade, incrementa a versão dos que mudaram e sincroniza todos. O arrasto mede a distância de Chebyshev em quadrados. Voltar a Livre mantém as posições.
- **Mestre:** na aba GM, arraste tokens, selecione personagens para editar HP, mana, status, habilidades, dono, imagem e visibilidade, e crie tokens rápidos. Na aba Grid, selecione ferramentas para pintar terreno ou névoa, colocar/apagar parede, adicionar texto e mover imagem. A imagem de mapa tem escala ajustável.
- **Jogador:** barra inferior para personagens, HP, mana e habilidades. A aba Dados abre o Caroba Dice existente. Rolagens podem ficar só no histórico local ou ser enviadas à mesa ou só ao GM.

## Desenvolvimento

`npm run dev` compila o Dice e inicia Vite em `http://localhost:5173` e o servidor em `http://localhost:4174`. Abra o endereço do servidor em 4174 para testar QR e o fluxo completo. O Dice também pode ser aberto sozinho com `npm run dice:start` em `http://localhost:4175`. `npm run typecheck` verifica TypeScript; `npm test` executa os testes.

Banco e imagens ficam em `data/` (ignorados pelo Git). Para usar outro diretório, defina `CAROBA_DATA_DIR`; para outra porta, `PORT`. Faça backup de `data/` com o servidor fechado.

## Arquitetura e limites

Leia [docs/ARQUITETURA.md](docs/ARQUITETURA.md) para protocolo, banco, segurança, fog of war, linha de visão e desempenho.

A chave de mestre é persistida no SQLite e entregue ao navegador somente por uma requisição de loopback no PC do servidor. Sessões dos jogadores usam tokens aleatórios de 256 bits e ficam no armazenamento local do navegador. O HTTP local pressupõe uma rede Wi-Fi confiável: quem consegue capturar o tráfego da rede pode observar credenciais de sessão. Para uma rede não confiável, seria necessário servir HTTPS com um certificado aceito pelos celulares.

O mapa é uma imagem estática ou uma grade vazia. A névoa protege os dados de tokens, textos, terreno e paredes escondidos; o servidor entrega aos jogadores uma cópia da imagem com as células escondidas mascaradas. A linha de visão filtra tokens de terceiros a partir dos tokens do jogador. A revelação parcial mostra o terreno, mas não tokens de terceiros. O mestre deve pintar como escondidas as áreas secretas antes de convidar jogadores.

