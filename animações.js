    const canvas = document.getElementById("canvas-pecas");
    const ctx = canvas.getContext("2d");
    const tabuleiro = document.getElementById("tabuleiro");
    const peca = tabuleiro.querySelector(".peca.sel");

    const posicao = { de: [sr, sc], para: [r, c] };
    const linha_inicial = posicao.de[0];
    const coluna_inicial = posicao.de[1];
    const linha_final = posicao.para[0];
    const coluna_final = posicao.para[1];

    const tamanho_tabuleiro = tabuleiro.width;

    // converter para pixeis(x,y)
    const x_inicial = (coluna_inicial + 0.5) * tamanho_tabuleiro / 5;
    const y_inicial = (linha_inicial + 0.5) * tamanho_tabuleiro / 5;

    const x_final = (coluna_final + 0.5) * tamanho_tabuleiro / 5;
    const y_final = (linha_final + 0.5) * tamanho_tabuleiro / 5;

    let x_atual = x_inicial;
    let y_atual = y_inicial;

    const diametro_peca = 0.142;

    function desenhar_peca(){
        ctx.beginPath();
        ctx.arc(x_inicial,y_inicial, tamanho_tabuleiro * diametro_peca / 2, 0, Math.PI * 2);
        if(é azul){
            ctx.fillStyle = "#0F4C81";
        }
        else {
            ctx.fillStyle = "#b11509";
        }
        ctx.fill();
    }

    function animar_peca() {
        const x_alvo = x_final - x_atual;
        const y_alvo = y_final - y_atual;
        const distancia = Math.hypot(x_alvo,y_alvo);
        const velocidade = 5; // desenha a cada 5px

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.translate(x_atual - x_inicial, y_atual - y_inicial);
        desenhar_peca();
        ctx.restore();

        // se ja tiver perto o suficiente termina a animacao
        if (distancia <= velocidade) { 
            x_atual = x_final;
            y_atual = y_final;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }

        x_atual += (x_alvo / distancia) * velocidade;
        y_atual += (y_alvo / distancia) * velocidade;

        requestAnimationFrame(animar_peca);
    }

    animar_peca();