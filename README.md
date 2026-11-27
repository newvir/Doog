# DOOG: O Cão do Sertão

Um tiro em primeira pessoa no estilo dos anos 90, com um cachorro no interior do Ceará. Um jogo de Kirk.
*A 90s-style first-person shooter starring a dog in the backlands of Ceará, Brazil. Portuguese and English.*

## Como jogar
Abra o `index.html` no navegador (PC ou celular).

**No PC**
- **W A S D / setas**: andar e virar · **Mouse**: olhar (clique na tela)
- **Clique ou Ctrl**: atacar · **Espaço ou E**: abrir porta / apertar a saída
- **Shift**: correr · **1-7**: armas · **Tab**: mapa · **M**: música · **Esc**: menu
- **- e +**: sensibilidade da câmera (também em Opções → Câmera)

**No celular**: deixe na horizontal. Lado esquerdo da tela = joystick para andar, lado direito = deslize para olhar. Os botões AU! (atacar), ABRIR, ARMA, MAPA e II (pausa) ficam na tela.

**Idioma**: Opções → Idioma (Português / English). O jogo escolhe sozinho pelo idioma do aparelho.

**Progresso salvo**: o jogo guarda no navegador a última fase (menu **Continuar**) e os seus **Recordes**.

## Robô testador
O robô joga o jogo todo sozinho e gera um relatório de erros (.txt) para enviar ao desenvolvedor.
- Jeito fácil: abra o jogo com `#robo` no fim do endereço (ex.: `https://SEU-USUARIO.github.io/doog/#robo`) ou vá em Opções → Robô de teste.
- Ou instale `robo/doog-robo.user.js` no Tampermonkey.
Deixe a aba aberta e visível enquanto ele joga. No fim, clique em **⬇ Relatório**.

## Publicar no GitHub Pages
1. Crie um repositório e envie **todos** estes arquivos (o `index.html` precisa ficar na raiz).
2. **Settings → Pages** → "Deploy from a branch" → branch `main`, pasta `/ (root)` → Save.
3. Em 1 ou 2 minutos o jogo fica em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.
