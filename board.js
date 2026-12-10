"use strict";

const N = 5;
const VAZIO = 0, AZUL = 1, VERMELHA = 2;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

const oposta = (cor) => (cor === AZUL ? VERMELHA : AZUL);
const frente = (cor) => (cor === AZUL ? 1 : -1);        // sentido do avanço, em linhas
const chave = (r, c) => r * N + c;

class Tabuleiro {
  constructor(g) {
    this.g = g || Tabuleiro.inicial();
  }

  // Azuis em cima, vermelhas em baixo; só o centro fica vazio.
  static inicial() {
    const g = [];
    for (let r = 0; r < N; r++) {
      g.push([]);
      for (let c = 0; c < N; c++) {
        let v = VAZIO;
        if (r < 2) v = AZUL;
        else if (r > 2) v = VERMELHA;
        else if (c < 2) v = AZUL;
        else if (c > 2) v = VERMELHA;
        g[r].push(v);
      }
    }
    return g;
  }
  
  clone() { return new Tabuleiro(this.g.map((l) => l.slice())); }
  static dentro(r, c) { return r >= 0 && r < N && c >= 0 && c < N; }
  // Diagonais só existem a partir de posições com (r + c) par.
  static temLinha(r, c, dr, dc) { return dr === 0 || dc === 0 || (r + c) % 2 === 0; }
  
  conta(cor) { return this.g.flat().filter((v) => v === cor).length; }
  
  pecas(cor) {
    const l = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (this.g[r][c] === cor) l.push([r, c]);
    return l;
  }
  
  // Destinos de um movimento simples: adjacente, com linha, sem recuar.
  simplesDe(r, c, cor) {
    const res = [];
    for (const [dr, dc] of DIRS) {
      if (dr === -frente(cor)) continue;
      const r2 = r + dr, c2 = c + dc;
      if (Tabuleiro.temLinha(r, c, dr, dc) && Tabuleiro.dentro(r2, c2) && this.g[r2][c2] === VAZIO) res.push([r2, c2]);
    }
    return res;
  }

  // Saltos possíveis (um só salto) a partir de (r,c); vis = posições já ocupadas nesta jogada.
  saltos(r, c, cor, vis) {
    const res = [];
    for (const [dr, dc] of DIRS) {
      if (!Tabuleiro.temLinha(r, c, dr, dc)) continue;
      const mr = r + dr, mc = c + dc, r2 = r + 2 * dr, c2 = c + 2 * dc;
      if (!Tabuleiro.dentro(r2, c2)) continue;
      if (this.g[mr][mc] === oposta(cor) && this.g[r2][c2] === VAZIO && !vis.has(chave(r2, c2))) {
        res.push({ meio: [mr, mc], para: [r2, c2] });
      }
    }
    return res;
  }
  
  pecasComCaptura(cor) {
    return this.pecas(cor).filter(([r, c]) => this.saltos(r, c, cor, new Set([chave(r, c)])).length > 0);
  }

  movimentosSimples(cor) {
    const l = [];
    for (const [r, c] of this.pecas(cor)) for (const para of this.simplesDe(r, c, cor)) l.push({ de: [r, c], para });
    return l;
  }
  
  // Todas as capturas (múltiplas) até não haver mais saltos. Cada uma: { de, passos: [{meio, para}] }
  sequencias(cor) {
    const out = [];
    for (const [r, c] of this.pecas(cor)) this._seq([r, c], r, c, cor, new Set([chave(r, c)]), [], out);
    return out;
  }
  
  _seq(de, r, c, cor, vis, passos, out) {
    const js = this.saltos(r, c, cor, vis);
    if (!js.length) {
      if (passos.length) out.push({ de, passos: passos.slice() });
      return;
    }
    for (const j of js) {
      const [mr, mc] = j.meio, [pr, pc] = j.para;
      this.g[pr][pc] = cor; this.g[r][c] = VAZIO; this.g[mr][mc] = VAZIO;
      vis.add(chave(pr, pc)); passos.push(j);
      this._seq(de, pr, pc, cor, vis, passos, out);
      passos.pop(); vis.delete(chave(pr, pc));
      this.g[r][c] = cor; this.g[pr][pc] = VAZIO; this.g[mr][mc] = oposta(cor);
    }
  }
  
  aplica(m) {
    let [r, c] = m.de;
    const cor = this.g[r][c];
    if (m.passos) {
      for (const p of m.passos) {
        this.g[r][c] = VAZIO;
        this.g[p.meio[0]][p.meio[1]] = VAZIO;
        this.g[p.para[0]][p.para[1]] = cor;
        [r, c] = p.para;
      }
    } else {
      this.g[r][c] = VAZIO;
      this.g[m.para[0]][m.para[1]] = cor;
    }
  }

  semJogadas(cor) {
    return this.movimentosSimples(cor).length === 0 && this.pecasComCaptura(cor).length === 0;
  }
}

module.exports = {Tabuleiro};