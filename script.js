"use strict";
import { register, join, notify, draw, newEventSource, leave } from "./requests.js";
import {IA} from "./IA.js";
import {Tabuleiro} from "./Tabuleiro.js";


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
    this.caixa = $("tabuleiro");
    this.constroiTabuleiro();
    this.Eventos();
    this.renderClassificacoes();
    this.atualiza();
    this.msg("Carrega em «Novo jogo» para começar.");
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

  }

  /* ---------- desenho ---------- */
  desenha() {
    this.gMarcas.replaceChildren();
    this.gPecas.replaceChildren();
    const mostraSopro = this.ativo && this.vez === this.player && !this.jaSoprou && !this.sel && !this.seq;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const v = this.tab.g[r][c];
      if (!v) continue;
      let cls = "peca " + (v === AZUL ? "azul" : "vermelha");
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
    $("btn-empate").textContent = this.empateProposto ? "Aceitar empate" : "Propor empate";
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
    const vezServidor = data.turn === this.nick ? this.player : this.adversario;
    if (!this.ativo){ // iniciar jogo online
      this.ativo = true;
      this.sopravel = [];
      this.semCaptura = 0;
      this.proximaProposta = 30;
      this.empateProposto = false;
      this.nota = "";
      this.numeroRonda = 0;
      $("lista-movimentos").replaceChildren();
      this.msg("Jogo encontrado.");
      this.player = VERMELHA; // localmente sou sempre as vermelhas, talvez mudar isto depois
      this.adversario = AZUL;
      this.eco = [];
      this.advSel = null; 
      this.advMov = null;
      this.nickAdv = Object.keys(data.players).find((n) => n !== this.nick); // guardar nome do adversario
      this.rodar = data.players[this.nick] === "Red";
      this.vez = data.initial === this.nick ? this.player : this.adversario;
      this.iniciaJogada();
    }
    else { // so verifico os movimentos do adversario porque os outros sao feitos localmente(perguntar ao professor se isto e correto)
      if ("acceptedDraw in data")
        return this.atualizarDraw(data.acceptedDraw);
      if ("winner" in data) {
        const winner = data.winner === this.nick ? this.player : this.adversario;
        return this.fim(winner, "");
      }
      if (!data.position) return ; // por enquanto fica assim 
      const { row, column } = data.position; 
      if (this.eco.length && igual(this.eco[0], [row, column])) {
        this.eco.shift();                               // eco de uma posição minha: ignorar
        return;
      }
      const [r,c] = this.srv(row, column);
      this.posicaoAdv(r, c);
      if (data.turn === this.nick) this.fimJogadaAdv(data);   // o turno voltou para mim
      
      
      // if (this.vez !== vezServidor) { // turno mudou
      //   if (vezServidor === this.player) { 
      //     if (this.tab.g[r][c] == VAZIO) { // jogador online fez movimento simples
      //       const mov = { de: this.sel, para: [r, c] }; 
      //       this.tab.aplica(mov);
      //       this.log(`${this.nickAdv}: ${descreve(mov)}`, this.adversario);
      //       this.sel = null;
      //       return this.terminaJogada(mov); // troca a vez e inicia jogada do player local
      //     }
      //     // jogador online fez captura multipla e o recebido aqui foi a repeticao da ultima posicao
      //     this.vez = vezServidor;
      //     return this.iniciaJogada(); // so inicia a jogada quando troca pra mim
      //     // this.sel = null;
      //   }
      // }
      // // chega aqui se nao for a primeira jogada do turno

      // if (vezServidor === this.adversario) {
      //   if (this.tab.g[data.position.row][data.position.column] === this.player ) // se a peça selecionada é nossa, sopra
      //     this.soprar(this.adversario, data.position.row, data.position.column); // verificar se isto esta bem
      //   else if (this.sel !== null){ // tanto faz verificar com a peça selecionada ou se a posicao que vem e um espaço vazio 
      //   // mas vou deixar assim para ver se estou a fazer bem a gestao da this.sel
      //     // captura multipla do adversario, aplica movimento por movimento
      //     const mov = { de: this.sel, para: [r, c] }; 
      //     this.tab.aplica(mov);
      //     this.log(`${this.nickAdv}: ${descreve(mov)}`, this.adversario);
      //   }
      //   this.sel = [r, c]; // atualiza peça selecionada tanto para multipla como para a primeira peça recevida
      // }
      
    }
  }


  atualizarDraw(players) { // gerir empates no jogo online
    if (this.nick in players && this.adversario in players) {
      this.fim(null, "");
    }
    else if (this.nick in players) {
      $("btn-empate").textContent = "Pedido enviado!";
      this.msg("Pediste empate ao teu adversário.");
    }
    else {
      $("btn-empate").textContent = "Aceitar empate";
      this.msg("O teu adversário sugeriu um empate, clica em 'Aceitar empate' se quiseres.");
    }
  }

  // funcao para rodar as peças do que joga de red no server
  srv(r, c) { return this.rodar ? [4 - r, 4 - c] : [r, c]; }

  posicaoAdv(r, c) {
    const v = this.tab.g[r][c];
    if (!this.advSel) {                               // primeira posição, ou a seguir a um sopro
      if (v === this.player) this.sopraPeca(this.adversario, r, c);   // peça minha: sopro
      else if (v === this.adversario) {               // peça dele: é a que vai mover
        this.advSel = [r, c];
        this.advMov = { de: [r, c], passos: [] };
      }
      return;
    }
    if (igual(this.advSel, [r, c])) return;           // repetição: marca o fim da captura
    const [sr, sc] = this.advSel;
    if (Math.max(Math.abs(r - sr), Math.abs(c - sc)) === 1) {   // distância 1: movimento simples
      this.advMov = { de: [sr, sc], para: [r, c] };
      this.tab.aplica(this.advMov);
    } else {                                           // distância 2: salto
      const passo = { meio: [(sr + r) / 2, (sc + c) / 2], para: [r, c] };
      this.tab.aplica({ de: [sr, sc], passos: [passo] });
      this.advMov.passos.push(passo);
      this.advSel = [r, c];
    }
    this.atualiza();                                  // aqui é o sítio para chamar a animação
  }


  fimJogadaAdv(data) {
    const mov = this.advMov;
    this.advSel = null;
    this.advMov = null;
    if (!mov) return;
    this.log(`${this.nickAdv}: ${descreve(mov)}`, this.adversario);
    this.confereTabuleiro(data);
    this.terminaJogada(mov);        // this.vez ainda é o adversário: calcula o que posso soprar e inicia a minha jogada
  }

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
    if ($('cfg-adversario').value == 'pc') {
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
      $("lista-movimentos").replaceChildren();
      this.iniciaJogada();
    }
    else {
      this.online=true;
      if (!this.nick) {  // ainda não fez login
        return this.msg("Tens de entrar antes de jogar online.");
      }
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
    clearTimeout(this.afkTimer);
    if (this.tab.semJogadas(this.vez)) {
      return this.fim(oposta(this.vez), `${NOME[this.vez]} sem jogadas válidas.`);
    }
    
    this.capsInicio = this.tab.pecasComCaptura(this.vez);
    if (this.vez === this.player) {
      if (this.online) { // timeout de 2mins a jogar online
        this.afkTimer = setTimeout(() => this.handleAFK(), 120000);
      }
      if (this.semCaptura >= this.proximaProposta && !this.online) {
        this.empateProposto = true;
        this.proximaProposta += 20;
        this.nota += " O computador propõe empate («Aceitar empate» para aceitar).";
      }
      let t = `${this.nota} A tua vez.`;
      if (this.sopravel.length) t += " Podes soprar uma peça assinalada a laranja antes de jogar.";
      if (this.capsInicio.length) t += " Tens captura obrigatória (se jogares sem capturar, o computador pode soprar).";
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

  async handleAFK() {
    try {
      const resposta = await leave(this.nick, this.password, this.jogoId);
      this.fim(oposta(this.vez), "Desconectado por inatividade.");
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
    if (cor === this.player) this.empateProposto = false;
    clearTimeout(this.afkTimer);
    this.vez = oposta(cor);
    this.iniciaJogada();
  }

  async clique(r, c) {
    if (this.aEnviar) return ; // se estiver a enviar uma posicao ao servidor, nao deixar fazer outra jogada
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
      if (!(await this.envia(this.sel))) return;
      if (!(await this.envia([r, c]))) return;
      const mov = { de: [sr, sc], para: [r, c] }; 
      this.tab.aplica(mov);
      this.log(`${NOME[h]}: ${descreve(mov)}`, h);
      return this.terminaJogada(mov);
    }
    const salto = this.tab.saltos(sr, sc, h, new Set([chave(sr, sc)])).find((j) => igual(j.para, [r, c]));
    if (salto) {                                 // primeira captura
      if (!(await this.envia(this.sel))) return;
      if (!(await this.envia([r, c]))) return;
      this.seq = { de: [sr, sc], vis: new Set([chave(sr, sc)]), passos: [] };
      return this.saltaSeq(salto);
    }
    this.msg("Jogada inválida: só podes mover para uma posição ligada por linha, sem recuar, ou saltar sobre uma peça adversária.");
  }

  // Envia posições ao servidor, uma a uma e por ordem. Devolve false se alguma falhar.
  async envia(posicao) {
    if (!this.online) return true;
    this.aEnviar = true;
    const [r, c] = this.srv(posicao[0], posicao[1]);
    this.eco.push([r, c]);  // vou receber o eco desta posição
    try {
      await notify(this.nick, this.password, this.jogoId, {row: r, column: c});
      console.log("A enviar a peça (" + r + "," + c +"). ") // debug 
      return true;
    } catch (err) {
      this.eco.pop(); 
      this.msg("Erro a comunicar com o servidor na peça (" + r + "," + c +"): " + err.message);
      return false;
    } finally {
      this.aEnviar = false;
    }
  }

  async cliqueSequencia(r, c) {
    const [ar, ac] = this.sel;
    if (igual(this.sel, [r, c])) return this.fimSequencia();
    const salto = this.tab.saltos(ar, ac, this.player, this.seq.vis).find((j) => igual(j.para, [r, c]));
    if (salto) {
      if (!(await this.envia([r, c]))) return ; // enviar posicao do salto ao server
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

  async fimSequencia() {
    if (!(await this.envia(this.sel))) return; // enviar repetição de ultima posicao ao server
    const mov = { de: this.seq.de, passos: this.seq.passos };
    this.log(`${NOME[this.player]}: ${descreve(mov)}`, this.player);
    this.seq = null;
    this.sel = null;
    this.terminaJogada(mov);
  }

  async soprar(r, c) { // so quando sou eu a soprar
    if (!(await this.envia([r, c]))) return; // enviar posicao da peça soprada e nao efetuar mudanças no tabuleiro se der erro
    this.sopraPeca(this.player, r, c);
  }

  sopraPeca(player, r, c) { // para o sopro adversario online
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
    // if (this.vez !== this.player) return this.msg("Só podes propor empate na tua vez.");
    if (this.online) {
      try {
        await draw(this.nick, this.password, this.jogoId);
        if (this.empateProposto) return this.fim(null, "Empate por acordo."); 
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
    this.fim(this.adversario, "Desististe do jogo.");
  }

  fim(vencedor, motivo) {
    if (this.online)
      this.eventSource.close();
    clearTimeout(this.timer);
    clearTimeout(this.afkTimer);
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

  /* ---------- classificações (localStorage; só jogos contra o computador) ---------- */
  static lerClassif() {
    try { return JSON.parse(localStorage.getItem(CHAVE_CLASSIF)) || {}; } catch (e) { return {}; }
  }

  regista(vencedor) {
    const d = Jogo.lerClassif();
    const e = d[this.nivel] || { v: 0, d: 0, e: 0 };
    e[vencedor === null ? "e" : vencedor === this.player ? "v" : "d"]++;
    d[this.nivel] = e;
    try { localStorage.setItem(CHAVE_CLASSIF, JSON.stringify(d)); } catch (err) { /* sem armazenamento */ }
    this.renderClassificacoes();
  }

  renderClassificacoes() {
    const d = Jogo.lerClassif();
    const corpo = $("tab-classificacoes");
    corpo.replaceChildren();
    for (const n in NIVEIS) {
      const e = d[n] || { v: 0, d: 0, e: 0 };
      const tr = document.createElement("tr");
      for (const x of [NIVEIS[n], e.v, e.d, e.e]) {
        const td = document.createElement("td");
        td.textContent = x;
        tr.append(td);
      }
      corpo.append(tr);
    }
  }
}

new Jogo();
