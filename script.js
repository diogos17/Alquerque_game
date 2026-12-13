"use strict";
import { register, join, notify, draw, ranking,  newEventSource, leave } from "./requests.js";
import {IA} from "./IA.js";
import {Tabuleiro} from "./Tabuleiro.js";
import {animar_peca} from "./animacoes.js";


const N = 5;
const VAZIO = 0, AZUL = 1, VERMELHA = 2;
const NOME = { [AZUL]: "Azuis", [VERMELHA]: "Vermelhas" };
const NIVEIS = { 1: "Fácil", 2: "Médio", 3: "Difícil" };
// const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

const oposta = (cor) => (cor === AZUL ? VERMELHA : AZUL);
// const frente = (cor) => (cor === AZUL ? 1 : -1);        // sentido do avanço, em linhas
const chave = (r, c) => r * N + c;
const nome = (p) => "abcde"[p[1]] + (N - p[0]);          // [0,0] -> "a5"
const igual = (a, b) => a[0] === b[0] && a[1] === b[1];
const alea = (l) => l[Math.floor(Math.random() * l.length)];



/* ============================ Interface ============================ */
const pct = (i) => (40 + 100 * i) / 4.8;     // posição (em %) da linha/coluna i dentro do tabuleiro

// Cria um <div> com a classe dada
const mk = (cls, estilo = {}) => {
  const e = document.createElement("div");
  e.className = cls;
  Object.assign(e.style, estilo);
  return e;
};
// <div> centrado na posição (linha r, coluna c); guarda as coordenadas para o clique
const noPonto = (cls, r, c) => {
  const e = mk(cls, { left: pct(c) + "%", top: pct(r) + "%" });
  e.dataset.r = r;
  e.dataset.c = c;
  return e;
};
// segmento de linha: centro (cx,cy) em %, comprimento em % e ângulo em graus
const linha = (cx, cy, comp, ang) =>
  mk("linha", { left: cx + "%", top: cy + "%", width: comp + "%", transform: `translate(-50%, -50%) rotate(${ang}deg)` });
const $ = (id) => document.getElementById(id);
const CHAVE_CLASSIF = "alquerque.classificacoes";
const MAX_LOG = 30;      // máximo de linhas no registo de movimentos
const descreve = (m) => (m.passos ? [nome(m.de), ...m.passos.map((p) => nome(p.para))].join("×") : nome(m.de) + "-" + nome(m.para));

class Jogo {
  constructor() {
    this.player = VERMELHA;
    this.adversario = AZUL;
    this.online = false; // saber se estamos a jogar contra IA ou outro jogador
    this.position = null; // objeto a enviar no notify
    this.ativo = false;
    this.tab = new Tabuleiro();
    this.sopravel = [];     // peças do último jogador a mover que podem ser sopradas
    this.sel = null;        // peça selecionada
    this.seq = null;        // captura múltipla em curso
    this.vez = this.player; // usado apenas no jogo offline com IA
    this.nota = "";
    this.jogoId = "";
    this.numeroRonda = 0;
    this.cur = null;        // jogada em curso (de quem tem a vez)
    this.pendentes = 0;     // posições minhas enviadas e ainda não confirmadas pelo update
    this.caixa = $("tabuleiro");
    this.constroiTabuleiro();
    this.Eventos();
    this.renderClassificacoes();
    this.atualiza();
    this.msg("Carrega em «Novo jogo» para começar.");
    this.pedirRanking();
  }

  constroiTabuleiro() {
    const t = this.caixa;
    t.replaceChildren();
    // zonas de clique (por baixo de tudo)
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) t.append(noPonto("hit", r, c));
    // linhas horizontais e verticais
    const comp = pct(4) - pct(0);
    for (let i = 0; i < N; i++) t.append(linha(50, pct(i), comp, 0), linha(pct(i), 50, comp, 90));
    // diagonais grandes e losango
    t.append(linha(50, 50, comp * Math.SQRT2, 45), linha(50, 50, comp * Math.SQRT2, -45));
    const lado = (comp * Math.SQRT2) / 2;
    t.append(linha(pct(3), pct(1), lado, 45), linha(pct(3), pct(3), lado, -45),
             linha(pct(1), pct(3), lado, 45), linha(pct(1), pct(1), lado, -45));
    // as 25 posições
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) t.append(noPonto("ponto", r, c));
    // camadas dinâmicas: marcas de destino e peças (redesenhadas a cada alteração)
    this.gMarcas = mk("camada");
    this.gPecas = mk("camada");
    t.append(this.gMarcas, this.gPecas);
  }

  Eventos() {
    this.caixa.addEventListener("click", (e) => {
      const el = e.target.closest("[data-r]");
      if (el) this.clique(Number(el.dataset.r), Number(el.dataset.c));
    });
    $("btn-novo").addEventListener("click", () => this.novo());
    $("btn-empate").addEventListener("click", () => this.empate());
    $("btn-desistir").addEventListener("click", () => this.desistir());
    $('btn-pessoal').addEventListener("click", () => {
      $('tabela-pessoal').hidden = false;
      $('tabela-global').hidden = true;
      $('btn-pessoal').style.backgroundColor = '#b58863';
      $('btn-global').style.backgroundColor = '#3d3a37';
    })
    $('btn-global').addEventListener("click", () => {
      $('tabela-global').hidden = false;
      $('tabela-pessoal').hidden = true;
      $('btn-global').style.backgroundColor = '#b58863';
      $('btn-pessoal').style.backgroundColor = '#3d3a37';
    })
    // $("btn-sair").addEventListener("click", () => this.sair());
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") location.hash = ""; });

    const btnSubmit = $('submitButton');
    btnSubmit.onclick = async (e) => {
      e.preventDefault(); // nao recarregar a página
      const nick = document.getElementById("username").value.trim();
      const password = document.getElementById("password").value.trim();

      try {
        await register(nick,password);
        this.nick = nick;
        this.password = password;
        this.msg("Sessão iniciada como " + this.nick + ".");
      } catch(err) {
        this.msg("Erro na identificação.");
      }
      location.hash = ""; // fecha a sobreposição para se ver a mensagem
    }

    const adversario = $("cfg-adversario");
    const atualizaConfig = () => { // desativa as opçoes de baixo caso selecione outro jogador
      const online = adversario.value !== "pc";     
      $("cfg-primeiro").disabled = online;          
      $("cfg-nivel").disabled = online;             
    };
    adversario.addEventListener("change", atualizaConfig);   // correr sempre que mexemos no selecionador de adversario
    atualizaConfig(); 
  }

  /* ---------- desenho ---------- */
  desenha() {
    this.gMarcas.replaceChildren();
    this.gPecas.replaceChildren();
    const mostraSopro = this.ativo && this.vez === this.player && !this.jaSoprou && !this.sel && !this.seq;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const v = this.tab.g[r][c];
      if (!v) continue;
      const corVisual = this.trocaCores ? oposta(v) : v;
      let cls = "peca " + (corVisual === AZUL ? "azul" : "vermelha");
      if (this.escondida && igual(this.escondida, [r, c])) cls += " escondida"; // fica escondida para rodar a animação
      if (this.sel && igual(this.sel, [r, c])) cls += " sel";
      else if (mostraSopro && this.sopravel.some((p) => igual(p, [r, c]))) cls += " sopravel";
      this.gPecas.append(noPonto(cls, r, c));
    }
    for (const [r, c] of this.destinos()) this.gMarcas.append(noPonto("destino", r, c));
  }

  destinos() {
    if (!this.ativo || this.vez !== this.player || !this.sel) return [];
    const [r, c] = this.sel;
    const vis = this.seq ? this.seq.vis : new Set([chave(r, c)]);
    const saltos = this.tab.saltos(r, c, this.player, vis).map((j) => j.para);
    return this.seq ? saltos : this.tab.simplesDe(r, c, this.player).concat(saltos);
  }

  atualiza() {
    $("n-azul").textContent = this.tab.conta(AZUL);
    $("n-vermelha").textContent = this.tab.conta(VERMELHA);
    $("jog-azul").classList.toggle("ativo", this.ativo && this.vez === AZUL);
    $("jog-vermelha").classList.toggle("ativo", this.ativo && this.vez === VERMELHA);
    $("btn-empate").textContent = this.empateProposto ? "Aceitar empate"
                           : (this.empateEnviado ? "Pedido enviado!" : "Propor empate");
    let modo = "inativo";
    if (this.ativo) modo = this.vez !== this.player ? "espera" : this.seq ? "captura" : this.sel ? "destino" : "selecionar";
    this.caixa.dataset.modo = modo;       // o CSS muda o cursor consoante o modo
    this.desenha();
  }

  msg(t) { $("mensagens").textContent = t; }

  updateError(err) {
    console.error(err);
    this.msg("Perdeu-se a ligação ao servidor.");
  }

  updateMessage(data) {
    console.log("update:", data);   //debug
    if (!this.ativo){ // iniciar jogo online
      this.ativo = true;
      this.sopravel = [];
      this.semCaptura = 0;
      this.proximaProposta = 30;
      this.empateEnviado = false;
      this.empateProposto = false;
      this.nota = "";
      this.numeroRonda = 0;
      $("lista-movimentos").replaceChildren();
      this.msg("Jogo encontrado.");
      // this.player = VERMELHA; 
      // this.adversario = AZUL;
      this.defineCores(data.players[this.nick] === "Blue");
      this.advSel = null; 
      this.advMov = null;
      this.visualTimerP1 = null;
      this.visualTimerP2 = null;
      this.nickAdv = Object.keys(data.players).find((n) => n !== this.nick); // guardar nome do adversario
      document.getElementById("adversarioNick").textContent = this.nickAdv;
      this.rodar = data.players[this.nick] === "Red";
      this.vez = data.initial === this.nick ? this.player : this.adversario;
      this.iniciaJogada();
    }
    else { // so verifico os movimentos do adversario porque os outros sao feitos localmente(perguntar ao professor se isto e correto)
      if ("acceptedDraw" in data)
        return this.atualizarDraw(data.acceptedDraw);
      // this.empateEnviado = false;
      // this.empateProposto = false; // comentei isto porque o servidor guarda estado mesmo apos a jogada
      if ("winner" in data) {
        const winner = data.winner === null ? null : (data.winner === this.nick ? this.player : this.adversario);
        return this.fim(winner, "");
      }
      if (!data.position) return;
      const [r, c] = this.srv(data.position.row, data.position.column);    // servidor -> modelo
      const cor = this.vez;                                                // quem enviou: tinha a vez antes deste update
      const nickCurrent = cor === this.player ? this.nick : this.nickAdv;
      if (cor === this.player) this.pendentes = Math.max(0, this.pendentes - 1);   // confirmação de uma posição minha
      this.aplicaPosicao(cor, r, c);
      if (data.turn !== nickCurrent) this.fimJogada(data);                    // a vez passou: jogada completa
      
    }
  }

  defineCores(troca) {            // troca é true quando sou o primeiro a jogar (azuis)
    this.trocaCores = troca;
    NOME[AZUL] = troca ? "Vermelhas" : "Azuis";          // nome que se mostra para cada cor do modelo
    NOME[VERMELHA] = troca ? "Azuis" : "Vermelhas";
    const painel = (id, cor) => {
      const visual = troca ? oposta(cor) : cor;           // cor com que esse lado é desenhado
      $(id).querySelector(".avatar").className = "avatar " + (visual === AZUL ? "azul" : "vermelho");
      $(id).querySelector("small").firstChild.nodeValue = `Peças ${NOME[cor]} · `;
    };
    painel("jog-azul", AZUL);                             // parte de cima
    painel("jog-vermelha", VERMELHA);                     // parte de baixo 
  }

  aplicaPosicao(cor, r, c) {
    const meu = cor === this.player;
    const v = this.tab.g[r][c];
    
    if (!this.cur) {                                         // 1.ª posição da jogada
      // if (meu) this.iniciaJogada;
      if (v === oposta(cor)) return this.sopraPeca(cor, r, c);           // peça do outro: sopro
      if (v !== cor) return console.warn("Posição inesperada", r, c);
      this.cur = { de: [r, c], sel: [r, c], passos: [], visited: new Set([chave(r, c)]), simples: null };
      if (meu) this.sel = [r, c];
      return this.atualiza();
    }

    const [sr, sc] = this.cur.sel;
    if (igual(this.cur.sel, [r, c])) return;                 // repetição: fim da captura

    if (Math.max(Math.abs(r - sr), Math.abs(c - sc)) === 1) {            // distância 1 -> movimento simples
      this.cur.simples = { de: [sr, sc], para: [r, c] };
      this.tab.aplica(this.cur.simples);
      this.anima(this.cur.simples, cor);
    } else {                                                 // distância 2 -> salto
      const passo = { meio: [(sr + r) / 2, (sc + c) / 2], para: [r, c] };
      this.tab.aplica({ de: [sr, sc], passos: [passo] });
      this.anima({ de: [sr, sc], para: [r, c] }, cor);
      this.cur.passos.push(passo);
      this.cur.visited.add(chave(r, c));
      this.cur.sel = [r, c];
      if (meu) {                                             // prepara a interface para eu continuar a captura
        this.sel = [r, c];
        this.seq = this.cur;                                 
        if (!this.tab.saltos(r, c, cor, this.cur.visited).length) this.envia([r, c]);   // sem mais saltos: termino já
        else this.msg("Captura feita. Há mais capturas possíveis: escolhe a seguinte ou clica na peça para terminar.");
      }
    }
    this.atualiza();                                         // sítio para ligar a animação
  }

  anima(mov, cor) {
    this.escondida = mov.para;                          // a peça verdadeira fica invisível
    animar_peca(mov, this.trocaCores ? oposta(cor) : cor, () => {
      this.escondida = null;                            // quando a peça do canvas chega a real ja fica visivel
      this.atualiza();                                  // atualizar board para a peça real aparecer
    });
  }

  fimJogada(data) {
    const cor = this.vez;
    const jogada = this.cur;
    this.cur = null;
    if (!jogada) return;
    const mov = jogada.simples ?? { de: jogada.de, passos: jogada.passos };
    this.log(`${cor === this.player ? NOME[cor] : this.nickAdv}: ${descreve(mov)}`, cor);
    this.confereTabuleiro(data);
    this.terminaJogada(mov);      // this.vez ainda é quem jogou: calcula o que o outro pode soprar e passa a vez
  }


  atualizarDraw(players) { // gerir empates no jogo online
    // console.log(players, this.nickAdv); // debug
    const eu = players.includes(this.nick);
    const ele = players.includes(this.nickAdv);

    if (eu && ele) {                              
      return this.fim(null, "Empate por acordo.");
    }
    this.empateProposto = ele && !eu;                 
    this.empateEnviado = eu && !ele;               
    this.msg(eu ? "Pediste empate ao teu adversário."
                : "O teu adversário sugeriu empate. Clica em «Aceitar empate» se quiseres.");
    this.atualiza();
  }

  // funcao para rodar as peças do que joga de red no server
  srv(r, c) { return this.rodar ? [4 - r, 4 - c] : [r, c]; }

  confereTabuleiro(data) {
    const mapa = { [data.players[this.nick]]: this.player, [data.players[this.nickAdv]]: this.adversario };
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const [sr, sc] = this.srv(r, c);
      const esperado = mapa[data.pieces[sr][sc]] ?? VAZIO;
      if (this.tab.g[r][c] !== esperado) {
        console.warn("Diferença em", r, c);
        this.tab.g[r][c] = esperado;
      }
    }
  }

  // Histórico Movimentos

  log(t, cor) {
    if (cor === AZUL || cor === VERMELHA) cor = this.trocaCores ? oposta(cor) : cor;
    const lista = $("lista-movimentos");
    if (cor !== VERMELHA && cor !== AZUL) {
      const evento = document.createElement("li");
      evento.className = "evento-movimento";
      evento.textContent = t;
      lista.append(evento);
      while (lista.children.length > MAX_LOG) lista.firstElementChild.remove();
      return;
    }

    const rondas = lista.querySelectorAll(".linha-movimentos");
    const ultimaLinha = rondas[rondas.length - 1];

    let celula;

    if (ultimaLinha) {
      if (cor === VERMELHA) {
        celula = ultimaLinha.querySelector(".vermelhas");
      } else if (cor === AZUL) {
        celula = ultimaLinha.querySelector(".azuis");
      }
    }

    if (celula && celula.textContent === "") {
      celula.textContent = t;
      const vermelha = ultimaLinha.querySelector(".vermelhas");
      const azul = ultimaLinha.querySelector(".azuis");

      if (vermelha.textContent !== "" && azul.textContent !== "") {
        ultimaLinha.classList.add("ronda-completa");
      }
      return;
    }

    const li = document.createElement("li");
    li.className = "linha-movimentos";
    const numero = document.createElement("div");
    numero.className = "numero";
    this.numeroRonda++;
    numero.textContent = `${this.numeroRonda}.`;

    const vermelhas = document.createElement("div");
    vermelhas.className = "jogada vermelhas";

    const azuis = document.createElement("div");
    azuis.className = "jogada azuis";

    if (cor === VERMELHA) {
      vermelhas.textContent = t;
    } else if (cor === AZUL) {
      azuis.textContent = t;
    }

    li.append(numero, vermelhas, azuis);

    lista.append(li);
    while (lista.children.length > MAX_LOG) lista.firstElementChild.remove();   // apaga as mais antigas
  }

  /* ---------- fluxo do jogo ---------- */
  async novo() { // chamada quando se clica no botao de novo jogo
    clearTimeout(this.timer);
    this.tab = new Tabuleiro();
    this.eventSource?.close(); // caso o utilizador clique no botao de novo jogo sem ter acabado o antigo
    this.ativo = false;
    clearInterval(this.visualTimerP1);
    clearInterval(this.visualTimerP2);
    if ($('cfg-adversario').value == 'pc') {
      $("adversarioNick").textContent = "Computador";
      $('timer-player1').style.display = 'none';
      $('timer-player2').style.display = 'none';
      this.online = false;
      this.nivel = Number($("cfg-nivel").value);
      this.ia = new IA(this.nivel);
      this.vez = Number($("cfg-primeiro").value);
      this.ativo = true;
      this.sopravel = [];
      this.semCaptura = 0;
      this.proximaProposta = 30;
      this.empateProposto = false;
      this.nota = "";
      this.numeroRonda = 0;
      this.defineCores(false);
      $("lista-movimentos").replaceChildren();
      this.iniciaJogada();
    }
    else {
      this.online=true;
      if (!this.nick) {  // ainda não fez login
        return this.msg("Tens de entrar antes de jogar online.");
      }
      document.getElementById("player1").textContent = this.nick;
      try {
        const resposta = await join(31, this.nick, this.password);
        this.jogoId = resposta.game;     // string a identificar o jogo
        this.eventSource = newEventSource(this.jogoId, this.nick, (err) => this.updateError(err), (data) => this.updateMessage(data));
        this.msg("À espera de um adversário…");
      } catch (err) {
        this.msg("Erro ao entrar no jogo: " + err.message);
      }
      return; 
    }
    
  }

  iniciaJogada() {
    this.sel = null;
    this.seq = null;
    this.jaSoprou = false;
    // clearTimeout(this.afkTimer);

    if (this.online) { // timeout de 2mins a jogar online
      // this.afkTimer = setTimeout(() => this.handleAFK(), 120000);
      clearInterval(this.visualTimerP1);        // pára os dois
      clearInterval(this.visualTimerP2);
      $('timer-player1').style.display = 'none';
      $('timer-player2').style.display = 'none';
      if (this.vez === this.player) this.visualTimerP1 = this.startVisualTimer($('timer-player1'));
      else this.visualTimerP2 = this.startVisualTimer($('timer-player2'));
    }

    if (this.tab.semJogadas(this.vez) && !this.online) {
      return this.fim(oposta(this.vez), `${NOME[this.vez]} sem jogadas válidas.`);
    }
    
    this.capsInicio = this.tab.pecasComCaptura(this.vez);
    if (this.vez === this.player) {
      if (this.semCaptura >= this.proximaProposta && !this.online) {
        this.empateProposto = true;
        this.proximaProposta += 20;
        this.nota += " O computador propõe empate («Aceitar empate» para aceitar).";
      }
      let t = `${this.nota} A tua vez.`;
      if (this.sopravel.length) t += " Podes soprar uma peça assinalada a laranja antes de jogar.";
      this.nota = "";
      this.msg(t.trim());
      this.atualiza();
    } else if (!this.online){
      this.msg(`${this.nota} O computador está a pensar…`.trim());
      this.timer = setTimeout(() => this.jogaPC(), 1000);
    } else {
      this.msg("Vez do adversário.");
    }
    this.atualiza();
  }

  startVisualTimer(t) {
    t.style.display = 'inline-flex';
    var sec = 120;
    var timer = setInterval(() => {
        t.textContent= Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0':'') + sec % 60;
        sec--;
        if (sec < 20) {
          t.style.color = 'red';
        }
        else t.style.color = 'white';
        if (sec < 0) {
            clearInterval(timer);
            if (t.id === 'timer-player1')
              this.handleAFK();
            t.style.textContent = '2:00'; // para quando troca o turno nao aparecer o timer antigo num split second
        }
      }, 1000);
    return timer;
  }

  async handleAFK() {
    try {
      const resposta = await leave(this.nick, this.password, this.jogoId);
      // this.fim(oposta(this.vez), "Desconectado por inatividade.");
    } catch (err) {
      this.msg("Erro ao desconectar do jogo: " + err.message);
    }
  }

  // Fim da jogada de this.vez: calcula as peças sopráveis e passa a vez.
  terminaJogada(mov) {
    const cor = this.vez;
    let pos = [];
    if (mov.passos) {
      const vis = new Set([chave(...mov.de), ...mov.passos.map((p) => chave(...p.para))]);
      const fim = mov.passos[mov.passos.length - 1].para;
      if (this.tab.saltos(fim[0], fim[1], cor, vis).length) pos = [fim];   // parou com captura possível
      this.semCaptura = 0;
      this.proximaProposta = 30;
    } else {
      // jogou sem capturar: as peças que podiam capturar são sopráveis (a que se moveu, na nova posição)
      pos = this.capsInicio.map((p) => (igual(p, mov.de) ? mov.para : p));
      this.semCaptura++;
    }
    this.sopravel = pos;
    // if (cor === this.player) this.empateProposto = false;
    // clearTimeout(this.afkTimer);
    this.vez = oposta(cor);
    this.iniciaJogada();
  }

  clique(r, c) {
    if (this.aEnviar || this.pendentes) return ; // à espera do servidor, ignorar clique
    if (!this.ativo || this.vez !== this.player) return;
    const h = this.player;
    const v = this.tab.g[r][c];

    if (this.seq) return this.cliqueSequencia(r, c);

    if (v === oposta(h)) {                       // peça do adversário
      if (!this.sel && !this.jaSoprou && this.sopravel.some((p) => igual(p, [r, c]))) return this.soprar(r, c);
      return this.msg(this.sel ? "Destino inválido: escolhe uma posição assinalada a verde." : "Essa peça não pode ser soprada.");
    }
    if (v === h) {                               // seleciona (ou troca) a peça a jogar
      this.sel = [r, c];
      this.msg(`Peça ${nome(this.sel)} selecionada. Escolhe o destino (assinalado a verde) ou outra peça tua.`);
      return this.atualiza();
    }
    if (!this.sel) return this.msg("Seleciona primeiro uma das tuas peças.");

    const [sr, sc] = this.sel;
    if (this.tab.simplesDe(sr, sc, h).some((p) => igual(p, [r, c]))) {      // movimento simples
      if (this.online)
        return this.envia(this.sel, [r, c]); // aqui nao é preciso await porque dou return
      const mov = { de: [sr, sc], para: [r, c] }; 
      this.tab.aplica(mov);
      this.log(`${NOME[h]}: ${descreve(mov)}`, h);
      return this.terminaJogada(mov);
    }
    const salto = this.tab.saltos(sr, sc, h, new Set([chave(sr, sc)])).find((j) => igual(j.para, [r, c]));
    if (salto) {                                 // primeira captura
      if (this.online) 
        return this.envia(this.sel, [r, c]);
      this.seq = { de: [sr, sc], vis: new Set([chave(sr, sc)]), passos: [] };
      return this.saltaSeq(salto);
    }
    this.msg("Jogada inválida: só podes mover para uma posição ligada por linha, sem recuar, ou saltar sobre uma peça adversária.");
  }

  // Envia posições ao servidor, uma a uma e por ordem. Devolve false se alguma falhar.
  async envia(...posicoes) {                         // envia 1 ou 2 posições por ordem
    this.aEnviar = true;
    try {
      for (const p of posicoes) {
        const [r, c] = this.srv(p[0], p[1]);         // local -> servidor
        this.pendentes++;                            // vou receber o update desta posição
        try {
          await notify(this.nick, this.password, this.jogoId, { row: r, column: c });
        } catch (err) {
          this.pendentes--;                          // o servidor recusou: não haverá update
          this.msg("Erro a comunicar com o servidor na peça (" + r + "," + c +"): " + err.message)
          throw err;
        }
      }
      return true;
    } catch (err) {
      this.msg("Erro a comunicar com o servidor: " + err.message);
      return false;
    } finally {
      this.aEnviar = false;
    }
  }

  cliqueSequencia(r, c) {
    const [ar, ac] = this.sel;
    if (igual(this.sel, [r, c])) {
      if (this.online) return this.envia(this.sel); // repetição da posição: termina a captura
      return this.fimSequencia();
    }
    const salto = this.tab.saltos(ar, ac, this.player, this.seq.vis).find((j) => igual(j.para, [r, c]));
    if (salto) {
      if (this.online) return this.envia([r, c]); // enviar posicao do salto ao server
      return this.saltaSeq(salto);
    }
    this.msg("Captura inválida. Escolhe uma posição assinalada ou clica na peça para terminar a jogada.");
  }

  saltaSeq(j) {
    const h = this.player;
    const [r, c] = this.sel;
    this.tab.g[r][c] = VAZIO;
    this.tab.g[j.meio[0]][j.meio[1]] = VAZIO;
    this.tab.g[j.para[0]][j.para[1]] = h;
    this.seq.vis.add(chave(...j.para));
    this.seq.passos.push(j);
    this.sel = j.para;
    if (!this.tab.saltos(j.para[0], j.para[1], h, this.seq.vis).length) return this.fimSequencia();
    this.msg("Captura feita. Há mais capturas possíveis: escolhe a seguinte (verde) ou clica na peça para terminar.");
    this.atualiza();
  }

  fimSequencia() { // so offline
    const mov = { de: this.seq.de, passos: this.seq.passos };
    this.log(`${NOME[this.player]}: ${descreve(mov)}`, this.player);
    this.seq = null;
    this.sel = null;
    this.terminaJogada(mov);
  }

  soprar(r, c) { // so quando sou eu a soprar
    if (this.online) return this.envia([r, c]); // enviar posicao da peça soprada
    this.sopraPeca(this.player, r, c);
  }

  sopraPeca(player, r, c) { // chamada pelo update 
    this.tab.g[r][c] = VAZIO;
    this.jaSoprou = true;
    this.sopravel = [];
    this.capsInicio = this.tab.pecasComCaptura(this.vez);
    this.log(`${NOME[player]} sopram ${nome([r, c])}`);
    if (this.online) {
      let username = (player === this.player) ? this.nick : this.nickAdv;
      this.msg(`${username } sopra a peça em ${nome([r, c])}.`);
    }
    else {
      this.msg(`Sopraste a peça em ${nome([r, c])}.`);
    }
    this.atualiza();
  }

  /* ---------- computador ---------- */
  jogaPC() {
    if (!this.ativo) return;
    let nota = "";
    if (this.sopravel.length && this.ia.decideSoprar()) {
      const p = alea(this.sopravel);
      this.tab.g[p[0]][p[1]] = VAZIO;
      this.sopravel = [];
      this.capsInicio = this.tab.pecasComCaptura(this.adversario);
      this.log(`${NOME[this.adversario]} sopram ${nome(p)}`);
      nota = `O computador soprou a tua peça em ${nome(p)}. `;
    }
    const mov = this.ia.escolhe(this.tab, this.adversario);
    if (!mov) return this.fim(this.player, "O computador ficou sem jogadas.");
    this.tab.aplica(mov);
    this.log(`${NOME[this.adversario]}: ${descreve(mov)}`, this.adversario);
    this.nota = `${nota}O computador jogou ${descreve(mov)}.`;
    this.terminaJogada(mov);
  }

  /* ---------- comandos ---------- */
  async empate() {
    if (!this.ativo) return this.msg("Não há jogo a decorrer.");
    if (this.online) {
      if (this.empateEnviado) return ; // nao enviar outro pedido
      try {
        await draw(this.nick, this.password, this.jogoId);
        return ;
      }
      catch (err) {
        this.msg("Erro ao enviar pedido de empate: " + err.message);
        return ;
      }
    }
    if (this.tab.conta(this.adversario) <= this.tab.conta(this.player)) return this.fim(null, "O computador aceitou o empate.");
    this.msg("O computador recusou o empate.");
  }

  async desistir() {
    if (!this.ativo) return this.msg("Não há jogo a decorrer.");
    if (this.online) {
      try {
        const resposta = await leave(this.nick, this.password, this.jogoId);
        } catch (err) {
          this.msg("Erro ao desconectar do jogo: " + err.message);
      }
    }
  }

  async fim(vencedor, motivo) {
    if (!this.ativo) return;
    if (this.online) {
      clearInterval(this.visualTimerP1);
      clearInterval(this.visualTimerP2);
      await this.pedirRanking();
      this.eventSource.close();
    }
    clearTimeout(this.timer);
    // clearTimeout(this.afkTimer);
    this.ativo = false;
    this.seq = null;
    this.sel = null;
    this.empateProposto = false;
    const t = vencedor === null ? "Empate. " : vencedor === this.player ? "Ganhaste! " : "Perdeste. ";
    this.msg(t + motivo + " Carrega em «Novo jogo» para jogar outra vez.");
    this.log(t + motivo);
    if (!this.online) this.regista(vencedor);
    this.atualiza();
  }

  // classificações vs AI (localStorage)
  static lerClassif() {
    try { return JSON.parse(localStorage.getItem("alquerque.classificacoes")) } 
    catch (e) { return {}; }
  }

  regista(vencedor) {
    const d = Jogo.lerClassif();
    const e = d[this.nivel] || {v:0, d:0, e:0};

    e[vencedor === null ? "e" : vencedor === this.player ? "v" : "d"]++; // aumenta 1 a empate, derrota ou vitoria
    d[this.nivel] = e;
    try { localStorage.setItem("alquerque.classificacoes", JSON.stringify(d)); } catch (err) { console.log("Sem armazenamento em localstorage."); }
    this.renderClassificacoes();
  }

  renderClassificacoes() {
    const d = Jogo.lerClassif();
    const corpo = $("tab-classificacoes-pessoal");
    corpo.replaceChildren();
    for (const n in NIVEIS) {
      const e = d[n] || {v:0, d:0, e:0};
      const tr = document.createElement("tr");
      for (const x of [NIVEIS[n], e.v, e.d, e.e]) {
        const td = document.createElement("td");
        td.textContent = x;
        tr.append(td);
      }
      corpo.append(tr);
    }
  }

  async pedirRanking() {
    try {
        const response = await ranking(31);
        // console.log(response); // debug
        this.renderClassificacoesGlobal(response.ranking);
      } catch(err) {
        this.msg("Erro a mandar pedido de ranking :" + err.message)
        throw(err);
      }
  }

  renderClassificacoesGlobal(ranking) {
    const corpo = $("tab-classificacoes-global");
    corpo.replaceChildren();
    for (const idx in ranking) {
      const e = ranking[idx] ;
      const tr = document.createElement("tr");
      for (const x of [e.nick, e.games, e.victories]) {
        const td = document.createElement("td");
        td.textContent = x;
        tr.append(td);
      }
      corpo.append(tr);
    }
  }
}

new Jogo();