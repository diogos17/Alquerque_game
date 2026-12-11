const canvas = document.getElementById("canvas-pecas");
const ctx = canvas.getContext("2d");
const tabuleiro = document.getElementById("tabuleiro");
const peca = tabuleiro.querySelector(".peca.sel");


const VAZIO = 0, AZUL = 1, VERMELHA = 2;


function ajustar_canvas() {                          // o desenho tem o tamanho com que o canvas aparece
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
}
ajustar_canvas();
window.addEventListener("resize", ajustar_canvas);

function para_pixeis(linha, coluna) {                // a mesma conta do pct() do script.js
  return {
    x: ((40 + 100 * coluna) / 480) * canvas.width,
    y: ((40 + 100 * linha) / 480) * canvas.height,
  };
}

const diametro_peca = 0.142;

function desenhar_peca(x_inicial, y_inicial, cor){
    ctx.beginPath();
    ctx.arc(x_inicial,y_inicial, canvas.width * diametro_peca / 2, 0, Math.PI * 2);
    if(cor === AZUL){
        ctx.fillStyle = "#0F4C81";
    }
    else {
        ctx.fillStyle = "#b11509";
    }
    ctx.fill();
    ctx.lineWidth = 3;                                 // contorno, como a peça em CSS
    ctx.strokeStyle = "#0f0e0d";
    ctx.stroke();
}


function animar_peca(mov, cor, esconderPeca) {
  const inicio = para_pixeis(mov.de[0], mov.de[1]);
  const fim = para_pixeis(mov.para[0], mov.para[1]);
  const distancia = Math.hypot(fim.x - inicio.x, fim.y - inicio.y);
  const velocidade = 10;                              // pixéis por imagem
  let percorrido = 0;                                // fica fora da função que se repete

  function imagem() {
    percorrido += velocidade;
    const t = Math.min(percorrido / distancia, 1);   // 0 = partida, 1 = chegada
    const x = inicio.x + (fim.x - inicio.x) * t;
    const y = inicio.y + (fim.y - inicio.y) * t;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    desenhar_peca(x, y, cor);
    if (t < 1) {
      requestAnimationFrame(imagem);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      esconderPeca();                                  // avisa o Jogo: já pode mostrar a peça verdadeira
    }
  }
  imagem();
}

export { animar_peca };