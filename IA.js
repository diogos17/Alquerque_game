"use strict";

const N = 5;
const VAZIO = 0, AZUL = 1, VERMELHA = 2;

const oposta = (cor) => (cor === AZUL ? VERMELHA : AZUL);
const alea = (l) => l[Math.floor(Math.random() * l.length)];

export class IA {
  constructor(nivel) { this.nivel = nivel; }

  // Nível 1: aleatória. Nível 2: mistura aleatório / preferir capturas. Nível 3: minimax.
  escolhe(tab, cor) {
    const caps = tab.sequencias(cor);
    const todos = caps.concat(tab.movimentosSimples(cor));
    if (!todos.length) return null;
    if (this.nivel === 1) return alea(todos);
    if (this.nivel === 2) return caps.length && Math.random() < 0.6 ? alea(caps) : alea(todos);
    return this.minimax(tab, cor, 4);
  }

  // Probabilidade de soprar uma peça quando é possível.
  decideSoprar() { return Math.random() < { 1: 0.3, 2: 0.7, 3: 1 }[this.nivel]; } // 30% probabilidade na dif facil, 70% no medio e 100% no dificil

  // Na pesquisa a captura é sempre obrigatória.
  static movs(t, cor) {
    const caps = t.sequencias(cor);
    return caps.length ? caps : t.movimentosSimples(cor);
  }

  static avalia(t, cor) {
    let s = 0;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = t.g[r][c];
        if (!v) continue;
        const avanco = v === AZUL ? r : N - 1 - r;
        s += (v === cor ? 1 : -1) * (100 + 3 * avanco);
      }
    }
    return s;
  }

  static negamax(t, cor, prof, alfa, beta) {
    if (prof === 0) return IA.avalia(t, cor);
    const movs = IA.movs(t, cor);
    if (!movs.length) return -10000 - prof;      // sem jogadas: perde (quanto mais cedo, pior)
    let melhor = -Infinity;
    for (const m of movs) {
      const c = t.clone();
      c.aplica(m);
      melhor = Math.max(melhor, -IA.negamax(c, oposta(cor), prof - 1, -beta, -alfa));
      alfa = Math.max(alfa, melhor);
      if (alfa >= beta) break;
    }
    return melhor;
  }

  minimax(tab, cor, prof) {
    const movs = IA.movs(tab, cor).sort(() => Math.random() - 0.5);   // desempate aleatório
    let melhor = null, vm = -Infinity;
    for (const m of movs) {
      const c = tab.clone();
      c.aplica(m);
      const v = -IA.negamax(c, oposta(cor), prof - 1, -Infinity, Infinity);
      if (v > vm) { vm = v; melhor = m; }
    }
    return melhor;
  }
}