const http = require("http");
const url = require("url");
const fsp = require("fs").promises;
const crypto = require("crypto");
const { Tabuleiro } = require("./board");
const { notify } = require("./requests");

// Tipos de headers
const headers = {
  normal: {
    "Content-Type": "application/json",
  },
  sse: {
    "Content-Type": "text/event-stream",
    Connection: "keep-alive",
  },
};

const server = http.createServer(function (request, response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Cache-control", "no-cache");

  const parsedUrl = url.parse(request.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;

  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
  });
  request.on("end", () => {
    // Ver que tipo de pedido é
    switch (pathname) {
      case "/register":
        register(request, response, body);
        break;
      case "/join":
        join(request, response, body);
        break;
      case "/update":
        update(request, response, query);
        break;
      case "/notify":
        notify(request, response, body);
        break;
      default:
        response.writeHead(404);
        response.end();
    }
  });
});
server.listen(8000);

const games = new Map();
const matchmaking = new Map();

function respond(response, status, message = {}) {
  response.writeHead(status, headers.normal);
  response.end(JSON.stringify(message));
}

function sendEvent(response, data) {
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}

async function join(request, response, body) {
  if (request.method !== "POST") {
    respond(response, 405, { error: "Method not allowed" });
    return;
  }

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
    const game = games.get(gameId);

    if (game.players.includes(nick)) {
      respond(response, 409, { error: "Already waiting in this group" });
      return;
    }

    game.players.push(nick);
    game.matched = true;
    game.tabuleiro = new Tabuleiro();
    game.matchData = {
      players: {
        [game.players[0]]: "Blue",
        [game.players[1]]: "Red",
      },
      initial: game.players[0],
      turn: game.players[0],
      // pieces: [
      //   ["Blue", "Blue", "Red", "Red", "Blue"],
      //   ["Blue", "Blue", "Red", "Red", "Blue"],
      //   ["Blue", "Blue", "Red", "Red", "Blue"],
      //   ["Blue", "Blue", "Red", "Red", "Blue"],
      //   ["Blue", "Blue", "Red", "Red", "Blue"],
      // ],
    };
    matchmaking.delete(group);

    for (const stream of game.clientStreams.values()) {
      sendEvent(stream, game.matchData);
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
  if (request.method !== "GET") {
    respond(response, 405, { error: "Method not allowed" });
    return;
  }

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
    sendEvent(response, game.matchData);
  }
}

// Register client
async function register(request, response, body) {
  if (request.method !== "POST") {
    respond(response, 405, { error: "Method not allowed" });
    return;
  }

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

function notify(request, response, body) {
  if (request.method !== "POST") {
    respond(response, 405, { error: "Method not allowed" });
    return;
  }

  let data = {};
  try {
    data = JSON.parse(body);
  } catch {
    respond(response, 400, { error: "Invalid JSON" });
  }

  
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
