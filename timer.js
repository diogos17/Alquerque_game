const minutos_iniciais = 2;
let tempo = minutos_iniciais * 60;


const timer_azul = document.getElementById("timer-azul");
const timer_vermelha = document.getElementById("timer-vermelho");

function atualizarTimer(){
    const minutos = Math.floor(tempo/60); 
    let segundos = tempo % 60;
    
    if(segundos < 10){
        segundos = '0' + segundos;
    }
    else{
        segundos;
    }

    if (tempo > 0) {
        tempo--;
    }

    if (timer_azul) timer_azul.textContent = `${minutos}:${segundos}`;
    if (timer_vermelha) timer_vermelha.textContent = `${minutos}:${segundos}`;
}

atualizarTimer();
setInterval(atualizarTimer,1000);
