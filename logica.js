// logica.js — regras e estado de um jogo no servidor (não mexe em HTTP)
const { Tabuleiro } = require("./board");   // ajusta ao nome do teu ficheiro do tabuleiro

const N = 5;
const VAZIO = 0, AZUL = 1, VERMELHA = 2;

// No servidor a Red está em cima (no Tabuleiro é a AZUL, que desce)
// e a Blue está em baixo (no Tabuleiro é a VERMELHA, que sobe).
function nomeDaCor(cor) {
  if (cor === AZUL) return "Red";
  return "Blue";
}

function corOposta(cor) {
  if (cor === AZUL) return VERMELHA;
  return AZUL;
}

// número único para cada casa (o Tabuleiro usa isto para saber onde a peça já passou)
function chave(r, c) {
  return r * N + c;
}

function mesmaPosicao(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

// diz se a posição está na lista de posições
function estaNaLista(lista, pos) {
  for (let i = 0; i < lista.length; i++) {
    if (mesmaPosicao(lista[i], pos)) return true;
  }
  return false;
}

// Chamada quando o 2.º jogador entra no jogo. O 1.º a entrar joga primeiro e é a Blue.
function iniciaJogo(game) {
  const primeiro = game.players[0];
  const segundo = game.players[1];

  game.matched = true;
  game.tab = new Tabuleiro();
  game.cor = {};
  game.cor[primeiro] = VERMELHA;     // Blue, em baixo (no tabuleiro.js as cores estao trocadas, por isso depois troca se a cor no pieces)
  game.cor[segundo] = AZUL;          // Red, em cima
  game.initial = primeiro;
  game.turn = primeiro;

  game.rankingsRecorded = false;     // Prevenir vários /draws ou /leaves atualizarem as rankings mais do que uma vez

  game.cur = null;                   // jogada em curso (peça escolhida, saltos já feitos...)
  game.sopravel = [];                // peças de quem jogou antes que podem ser sopradas
  game.jaSoprou = false;
  game.capsInicio = game.tab.pecasComCaptura(game.cor[primeiro]);   // peças de quem joga que podem capturar
  game.over = false;
  game.data = estado(game, {}, {});
}

// Mensagem de update com o estado do jogo. position e selected só vão depois de uma jogada.
function estado(game, position, selected) {
  const pieces = [];
  for (let r = 0; r < N; r++) {
    const linha = [];
    for (let c = 0; c < N; c++) {
      const v = game.tab.g[r][c];
      if (v === VAZIO) linha.push(null);
      else linha.push(nomeDaCor(v));
    }
    pieces.push(linha);
  }

  const players = {};
  players[game.players[0]] = nomeDaCor(game.cor[game.players[0]]);
  players[game.players[1]] = nomeDaCor(game.cor[game.players[1]]);
  
  const msg = { initial: game.initial, pieces: pieces, players: players, turn: game.turn };
  if (game.sendDraw === true) {
    msg.acceptedDraw = game.acceptedDraw;
    if (game.acceptedDraw.length === 2) {
        game.over = true;
        msg.winner = game.winner = null;
    }
  }
  if (game.winner && game.players.includes(game.winner)) msg.winner = game.winner;
  if (position) msg.position = position;
  if (selected) msg.selected = selected;
  return msg;
}

// Processa UMA posição enviada por nick.
// Devolve { erro: "..." } ou { eventos: [mensagens a enviar aos dois jogadores] }
function processa(game, nick, pos) {
  if (game.over) return { erro: "Game is over" };
  if (nick !== game.turn) return { erro: "Not your turn" };

  if (!pos || !Number.isInteger(pos.row) || !Number.isInteger(pos.column)) {
    return { erro: "Invalid position" };
  }
  const r = pos.row;
  const c = pos.column;
  if (r < 0 || r >= N || c < 0 || c >= N) return { erro: "Invalid position" };

  const cor = game.cor[nick];
  const tab = game.tab;
  const v = tab.g[r][c];

  // ---- primeira posição da jogada: soprar uma peça ou escolher a peça a mover ----
  if (game.cur === null) {
    if (v === corOposta(cor)) {                          // peça do adversário: sopro
      if (game.jaSoprou || !estaNaLista(game.sopravel, [r, c])) {
        return { erro: "Cannot blow that piece" };
      }
      tab.g[r][c] = VAZIO;
      game.jaSoprou = true;
      game.sopravel = [];
      game.capsInicio = tab.pecasComCaptura(cor);        // sem aquela peça as capturas podem ser outras
      // return { eventos: [estado(game, pos, [])] };
      const eventos = [estado(game, pos, [])];
      if (tab.pecas(corOposta(cor)).length === 0) {
        game.over = true;
        game.winner = nick;
        eventos.push({ winner: nick });
      }
      return { eventos };
    }
    if (v === cor) {                                     // peça minha: é a que vai mover
      game.cur = { de: [r, c], sel: [r, c], passos: [], vis: new Set([chave(r, c)]), simples: null };
      return { eventos: [estado(game, pos, [{ row: r, column: c }])] };
    }
    return { erro: "Invalid position" };
  }

  // ---- já há uma peça escolhida ----
  const cur = game.cur;
  const sr = cur.sel[0];       // onde a peça está agora
  const sc = cur.sel[1];

  // a mesma posição outra vez: termina a captura (só vale depois de um salto)
  if (r === sr && c === sc) {
    if (cur.passos.length === 0) return { erro: "Select a destination first" };
    return fecha(game, pos);
  }

  // movimento simples (só se ainda não houve nenhum salto)
  if (cur.passos.length === 0) {
    const destinos = tab.simplesDe(sr, sc, cor);
    if (estaNaLista(destinos, [r, c])) {
      cur.simples = { de: [sr, sc], para: [r, c] };
      tab.aplica(cur.simples);
      return fecha(game, pos);                           // o movimento simples acaba aqui
    }
  }

  // salto (captura)
  const saltos = tab.saltos(sr, sc, cor, cur.vis);
  for (let i = 0; i < saltos.length; i++) {
    const salto = saltos[i];
    if (salto.para[0] === r && salto.para[1] === c) {
      tab.aplica({ de: [sr, sc], passos: [salto] });
      cur.passos.push(salto);
      cur.vis.add(chave(r, c));
      cur.sel = [r, c];
      return { eventos: [estado(game, pos, [{ row: r, column: c }])] };   // fica à espera de outro salto ou da repetição
    }
  }

  return { erro: "Invalid move" };
}

// Fim da jogada: vê o que o outro pode soprar, passa a vez e vê se o jogo acabou
function fecha(game, pos) {
  const nick = game.turn;
  const cor = game.cor[nick];
  const tab = game.tab;
  const cur = game.cur;

  // peças de quem acabou de jogar que o adversário pode soprar
  const sopravel = [];
  if (cur.passos.length > 0) {
    // capturou: só se pode soprar se parou quando ainda podia saltar mais
    const maisSaltos = tab.saltos(cur.sel[0], cur.sel[1], cor, cur.vis);
    if (maisSaltos.length > 0) sopravel.push(cur.sel);
  } else {
    // não capturou: podem-se soprar as peças que podiam capturar
    for (let i = 0; i < game.capsInicio.length; i++) {
      const p = game.capsInicio[i];
      if (mesmaPosicao(p, cur.de)) sopravel.push(cur.simples.para);   // essa peça mexeu-se: está noutro sítio
      else sopravel.push(p);
    }
  }
  game.sopravel = sopravel;

  // passa a vez
  game.cur = null;
  game.jaSoprou = false;
  if (nick === game.players[0]) game.turn = game.players[1];
  else game.turn = game.players[0];
  game.capsInicio = tab.pecasComCaptura(game.cor[game.turn]);

  const eventos = [estado(game, pos, [])];
  if (tab.semJogadas(game.cor[game.turn])) {             // quem vai jogar não tem peças nem jogadas: perdeu
    game.over = true;
    eventos.push({ winner: nick });
  }
  return { eventos: eventos };
}

module.exports = { iniciaJogo, estado, processa, corOposta };