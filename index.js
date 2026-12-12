const http = require("http");
const url = require("url");
const path = require("path");
const fsp = require("fs").promises;
const crypto = require("crypto");
const { iniciaJogo, estado, processa, corOposta } = require("./logica");


// Tipos de headers
const headers = {
  normal: {
    "Content-Type": "application/json",
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  },
  sse: {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Connection': 'keep-alive'
  }
};

const staticFiles = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/script.js": ["script.js", "text/javascript; charset=utf-8"],
  "/requests.js": ["requests.js", "text/javascript; charset=utf-8"],
  "/IA.js": ["IA.js", "text/javascript; charset=utf-8"],
  "/Tabuleiro.js": ["Tabuleiro.js", "text/javascript; charset=utf-8"],
  "/animacoes.js": ["animacoes.js", "text/javascript; charset=utf-8"]
};

const server = http.createServer(function (request, response) {

  const parsedUrl = url.parse(request.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;

  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
  });
  request.on("end", () => {
    switch(request.method) {
      case 'GET':
          if (pathname === "/update")
            update(request, response, query);
          else
            serveStaticFiles(pathname, response);
          break;
      case 'POST':
          answer = doPost(pathname, request, response, body);
          break;
      default:
          respond(response, 400);
    }
  });
});
server.listen(8000);

const games = new Map();
const matchmaking = new Map();

function doPost(pathname, request, response, body) {
  switch (pathname) {
      case "/register":
        register(request, response, body);
        break;
      case "/join":
        join(request, response, body);
        break;
      case "/notify":
        notify(request, response, body);
        break;
      case "/ranking":
        ranking(request, response, body);
        break;
      case "/draw":
        draw(request, response, body);
        break;
      case "/leave":
        leave(request, response, body);
        break;
      default:
        respond(response, 404);
    }
}

function respond(response, status, message = {}) {
  response.writeHead(status, headers.normal);
  response.end(JSON.stringify(message));
}

async function serveStaticFiles(pathname, response) {
  const file = staticFiles[pathname];
  if (!file) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  try {
    const content = await fsp.readFile(path.join(__dirname, file[0]));
    response.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": "no-cache"
    });
    response.end(content);
  } catch (error) {
    console.error("Static file request failed:", error);
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Unable to serve file");
  }
}

function sendEvent(response, data) {
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}

async function join(request, response, body) {

  let credentials;
  try {
    credentials = JSON.parse(body);
  } catch {
    respond(response, 400, { error: "Invalid JSON" });
    return;
  }

  const { group, nick, password } = credentials;
  if (!(await checkInfo(nick, password))) {
    respond(response, 401, { error: "Invalid credentials" });
    return;
  }

  let gameId;
  if (matchmaking.has(group)) {
    gameId = matchmaking.get(group);
    let game = games.get(gameId);
    if (!game)
      return respond(response, 404, "Invalid gameId");

    // if (game.players.includes(nick)) {
    //   respond(response, 400, { error: "Already waiting in this group" });
    //   return;
    // }

    game.players.push(nick);
    iniciaJogo(game);
    matchmaking.delete(group);

    for (const stream of game.clientStreams.values()) { // primeiro update do jogo
      sendEvent(stream, game.data);
    }
  } else {
    gameId = crypto.createHash("md5").update(`${group}:${nick}`).digest("hex");

    games.set(gameId, {
      group,
      players: [nick],
      matched: false,
      clientStreams: new Map(),
    });

    matchmaking.set(group, gameId);
  }

  respond(response, 200, { game: gameId });
}


function update(request, response, query) {

  const { game: gameId, nick } = query;
  const game = games.get(gameId);
  if (!game || !nick || !game.players.includes(nick)) {
    respond(response, 404, { error: "Game or player not found" });
    return;
  }

  response.writeHead(200, headers.sse);
  const oldStream = game.clientStreams.get(nick);
  if (oldStream) oldStream.end();

  game.clientStreams.set(nick, response);

  response.on("close", () => {
    if (game.clientStreams.get(nick) === response) {
      game.clientStreams.delete(nick);
    }
  });

  if (game.matched) {
    sendEvent(response, game.data);
  }
}


// Register client
async function register(request, response, body) {

  let credentials;
  try {
    credentials = JSON.parse(body);
  } catch {
    respond(response, 400, { error: "Invalid JSON" });
    return;
  }

  const { nick, password } = credentials;
  try {
    if (nick === "" || password === "") {
      respond(response, 401, { error: "User or password empty" });
      return;
    }

    let users = {};
    // Tenta aceder à database, não faz nada e o users permanece no estado default se o ficheiro não existir
    try {
      const data = await fsp.readFile("users.json", "utf-8");
      users = JSON.parse(data);
    } catch {}

    if (users[nick] === undefined) {
      const hash = crypto.createHash("md5").update(password).digest("hex");
      users[nick] = hash;
      await fsp.writeFile("users.json", JSON.stringify(users, null, 2));
    } else if (!(await checkInfo(nick, password))) {
      respond(response, 401, {
        error: "User registered with a different password",
      });
      return;
    }

    respond(response, 200);
  } catch (error) {
    console.error("Registration failed:", error);
    respond(response, 500, { error: "Registration failed" });
  }
}


async function notify(request, response, body) {

  let data = {};
  try {
    data = JSON.parse(body);
  } catch {
    return respond(response, 400, { error: "Invalid JSON" });
  }

  // const gameId = data.game;
  const {nick, password, game : gameId, position} = data;
  if (!(await checkInfo(nick, password)))
    return respond(response, 401, { error: "Invalid credentials" });

  let game = games.get(gameId);
  if (!game ) // verificar se isto esta bem depois
    return respond(response, 404, { error: "Invalid gameId" });
  if (!game.players.includes(nick))
    return respond(response, 401, { error: "Player not in game" });

  const aux = processa(game, nick, position);
  if (aux.erro) // verificar isto
    return respond (response, 400, {error: aux.erro});
    
  game.data = estado(game, position, position); // data que vai no update
  const winnerEvent = aux.eventos.find((event) => "winner" in event);
  if (winnerEvent)
    await recordRankingsOnce(game, winnerEvent.winner);

  for (const ev of aux.eventos) {
    for (const stream of game.clientStreams.values()) {
      sendEvent(stream, ev); // testar isto!
    }
  }
    
  respond(response, 200);

  
}

async function draw(request, response, body) {
  let data = {};
  try {
    data = JSON.parse(body);
  } catch {
    respond(response, 400, {error: "Invalid JSON"});
  }

  const {nick, password, game : gameId} = data;
  if (!(await checkInfo(nick, password)))
    return respond(response, 401, { error: "Invalid credentials" });

  let game = games.get(gameId);
  if (!game ) // verificar se isto esta bem depois
    respond(response, 401, { error: "Invalid gameId" });
  if (!game.players.includes(nick))
    return respond(response, 401, { error: "Invalid credentials" });

  if (!game.acceptedDraw) {
    game.acceptedDraw = [nick];
  } else if (!game.acceptedDraw.includes(nick)) {
    game.acceptedDraw.push(nick);
  }
  
  game.sendDraw = true; // flag para enviar o acceptedDraw so neste update
  game.data = estado(game);
  game.sendDraw = false;

  if(game.acceptedDraw.length === 2) {
    await recordRankingsOnce(game, null);
  }

  for (const stream of game.clientStreams.values()) { // mandar update
    sendEvent(stream, game.data);
  }
  respond(response, 200);

}

async function leave(request, response, body) {
  let data = {};
  try {
    data = JSON.parse(body);
  } catch {
    respond(response, 400, {error: "Invalid JSON"});
  }

  const {nick, password, game : gameId} = data; // verficar se estao direitos e mandar erro
  if (!(await checkInfo(nick, password)))
    return respond(response, 401, { error: "Invalid credentials" });

  let game = games.get(gameId);
  if (!game ) // verificar se isto esta bem depois
    respond(response, 401, { error: "Invalid gameId" });
  if (!game.players.includes(nick))
    return respond(response, 401, { error: "Invalid credentials" });

  
  game.over = true;
  game.winner = nick === game.players[0] ? game.players[1] : game.players[0];
  game.data = estado(game);

  await recordRankingsOnce(game, game.winner);

  for (const stream of game.clientStreams.values()) { // mandar update
    sendEvent(stream, game.data);
  }
  respond(response, 200);

}

async function ranking(request, response, body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return respond(response, 400, { error: "Invalid JSON" });
  }

  if (data.group === undefined || data.group === null)
    return respond(response, 400, { error: "Undefined group" });

  const result = await readRankings(data.group);
  respond(response, 200, result);
}

async function recordRankingsOnce(game, winner) {
  if (game.rankingsRecorded) return;
    game.rankingsRecorded = true;

  for (const nick of game.players) {
    await modifyRankings(nick === winner, game.group, nick);
  }
}

async function modifyRankings(win, group, nick) {
  let rankings={};
  try{
    const data= await fsp.readFile("rankings.json","utf-8");
    rankings= JSON.parse(data);
  } catch {}
  if(!rankings[group])
    rankings[group] = {"ranking":[]};

  let player = rankings[group].ranking.find((user) => user.nick === nick);
  if(!player) {
    player = {nick, "victories":0,"games":0}
    rankings[group].ranking.push(player);
  }

  if (win)
    player.victories++;
  player.games++;

  await fsp.writeFile("rankings.json", JSON.stringify(rankings, null, 2))
}

async function readRankings(group) {
  let rankings={};
  try{
    const data= await fsp.readFile("rankings.json","utf-8");
    rankings= JSON.parse(data);
  } catch {}

  if(!rankings[group])
      rankings[group] = {"ranking":[]};

  return rankings[group];
}

// Verificar se as credenciais estão corretas
async function checkInfo(nick, password) {
  try {
    const data = await fsp.readFile("users.json", "utf-8");
    const users = JSON.parse(data);
    if (users[nick] === undefined) return false;
    const hash = crypto.createHash("md5").update(password).digest("hex");
    return users[nick] === hash;
  } catch {}
  return false;
}
