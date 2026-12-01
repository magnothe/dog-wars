# DOG WARS: A Revolta dos Gatos

Jogo de navegador em pixel art, visão de cima: sobrevivência por ondas, progressão e **co-op online de verdade** (2 a 4 jogadores).

## Como rodar

Requisitos: Node.js 22.5+ (usa o SQLite nativo do Node).

```bash
npm install
npm run play      # compila o cliente e sobe o servidor em http://localhost:3000
```

- `npm start` sobe o servidor usando o build já existente (`client/dist`).
- `npm run dev` modo desenvolvimento (Vite com recarga automática, mesma porta 3000).
- Porta diferente: `PORT=8080 npm start`.

## Versão online (Vercel + Firebase)

O jogo roda online em **https://dogwar.vercel.app** (conectado ao GitHub) e também em **https://dog-wars-magno.web.app** (`firebase.json`, `firestore.rules` e `.firebaserc`):

- **Hospedagem**: Vercel (`https://dogwar.vercel.app` — atualiza automaticamente a cada `git push`) e Firebase Hosting (`https://dog-wars-magno.web.app`).
- **Login**: Firebase Authentication com **Login com Google (1 clique)** e **E-mail + Senha** (com recuperação de senha por e-mail).
- **Banco de dados de saves e ranking**: **Cloud Firestore** em `southamerica-east1` (São Paulo), com regras de segurança (`firestore.rules`) isolando cada save por usuário (`/saves/{uid}`) e mantendo o ranking global (`/leaderboard/{uid}`).
- **Para republicar atualizações**:
  ```bash
  npm run deploy
  ```
- **Co-op**: no site estático o multiplayer é **direto entre navegadores** (WebRTC via PeerJS), onde quem cria a sala hospeda a partida.

O cliente detecta sozinho qual modo usar (`/api/health`). Para testar o modo P2P localmente: `http://localhost:3000/?net=p2p`.

## Salvar o progresso

- Automático no navegador (localStorage).
- **Conta** (usuário + senha) na tela inicial ou em Configurações: o progresso fica salvo no servidor e pode ser carregado em qualquer computador.
- **Exportar / importar save**: código de texto ou arquivo `.json`.

## Praça online, chat e convites

- Ao entrar no lobby (Vila Canina) você já aparece para **todo mundo que está com o jogo aberto**, sem precisar criar sala.
- **Clique num jogador** (ou no nome dele no painel *ONLINE*, à esquerda) e em **CONVIDAR PARA A PARTY**: a sala é criada sozinha e o amigo recebe o convite com ACEITAR / RECUSAR.
- **Chat**: aperte **Enter** (ou o botão *CHAT*). No lobby a mensagem vai para a praça; na partida, só para a party. A mensagem aparece num balão em cima do pet.
- Na partida, amigos fora da tela aparecem como um **ícone na borda** com seta, nome e distância (pisca em vermelho se ele caiu).
- Modo servidor: a praça roda no `server/index.js`. Modo P2P (Vercel/Firebase): o primeiro navegador a pegar o ID fixo da praça no PeerJS repassa as mensagens; se ele sair, outro assume sozinho (`shared/net/plaza.js` + `client/src/game/plaza.js`).

## Jogar com um amigo

1. Rode o servidor numa máquina que o amigo consiga acessar (mesma rede: `http://SEU-IP:3000`; pela internet: libere/encaminhe a porta ou hospede o servidor).
2. Os dois abrem o jogo pelo **mesmo endereço**.
3. Um vai ao **Portal Online** → **CRIAR SALA** e manda o código de 5 letras.
4. O outro digita o código em **ENTRAR NA SALA** e clica **ESTOU PRONTO**.
5. O anfitrião escolhe o mapa e clica **INICIAR PARTIDA**.

O servidor roda a simulação da partida (gatos, tiros, dano, ondas, chefes) e envia o estado ~15 vezes por segundo. Cada cliente prevê o próprio movimento localmente para não ter atraso. Jogador caído pode ser revivido por um aliado que fique perto dele. Quem desconecta pode voltar à mesma partida em até 45 s.

## Controles

| Tecla | Ação |
|---|---|
| WASD | mover |
| Mouse | mirar |
| Botão esquerdo | atirar |
| Espaço | habilidade especial |
| Shift / botão direito | esquiva |
| E | interagir (prédios do lobby, trocar arma de caixas) |
| F | troca o modo de tiro: Manual → Automático (só atira e mira sozinho quando há gato no alcance) → Sempre |
| 1 / 2 / 3 | escolher carta de melhoria |
| Enter | chat |
| Clique num jogador (lobby) | convidar para a party |
| ESC | menu/pausa |

## Estrutura

```
shared/data     conteúdo: cachorros, gatos, chefes, armas, cartas, mapas, missões, conquistas, eventos
shared/sim      simulação (mesmo código no navegador e no servidor): mundo, IA, chefes, ondas, habilidades
server/         HTTP + API de progresso (SQLite em data/) + WebSocket com salas
client/src      React (menus/HUD) + motor Canvas (renderizador, áudio sintetizado, rede)
tools/          pipeline de sprites: recorta as folhas de assets_src/sheets e gera os atlas
```

## Sprites

As folhas originais ficam em `assets_src/sheets/N.jpg`. O mapeamento de cada animação está em `tools/manifest.mjs`.

```bash
node tools/analyze-sheets.mjs     # gera assets_src/debug/N.png com os quadros detectados numerados
node tools/build-atlas.mjs        # recorta, remove o fundo magenta e gera client/public/assets/atlas*.png
```

Para adicionar uma raça nova: coloque a folha em `assets_src/sheets/`, adicione a entrada em `tools/manifest.mjs`
(`run`, `attack`, `hurt`, `ko`, `special`, `portrait`), inclua o id em `DOGS_WITH_ART` (`shared/data/dogs.js`) e rode o build do atlas.
Gatos e armas seguem o mesmo esquema.

## Progresso salvo

O perfil é salvo no navegador (localStorage) e no banco SQLite do servidor (`data/dogwars.sqlite`).
O ranking global também fica nesse banco.
