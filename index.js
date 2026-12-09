const http = require("http");
const url = require("url");
const fsp = require("fs").promises;
const crypto = require("crypto");

const server = http.createServer(function (request, response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  // if (request.method === "OPTIONS") {
  //   response.writeHead(204);
  //   response.end();
  //   return;
  // }

  const parsedUrl = url.parse(request.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;

  switch (pathname) {
    case "/register":
      handleRegister(request, response);
      break;
    default:
      response.writeHead(404);
      response.end();
  }
});
server.listen(8000);

// Register
function handleRegister(request, response) {
  if (request.method !== "POST") {
    response.writeHead(405);
    response.end();
    return;
  }

  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
  });

  request.on("end", async () => {
    try {
      const { nick, password } = JSON.parse(body);
      let users = {};

      // Check if either field was empty and return an error
      if (nick === "" || password === "") {
        response.writeHead(401, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "Invalid Credentials" }));
        return;
      }

      // Try to read the file, if it doesnt exist it doesnt read it and users remains its default value
      try {
        const data = await fsp.readFile("users.json", "utf-8");
        users = JSON.parse(data);
      } catch {}

      // Make the password hash
      const hash = crypto.createHash("md5").update(password).digest("hex");

      // Check if the nick exists
      if (users[nick] === undefined) {
        users[nick] = hash;
        await fsp.writeFile("users.json", JSON.stringify(users, null, 2));
      } else {
        if (users[nick] === hash) {
          console.log("Passe correta");
        } else {
          console.log("Passe incorreta");

          response.writeHead(401, { "Content-Type": "application/json" });
          response.end(
            JSON.stringify({
              error: "User registered with a different password",
            }),
          );
          return;
        }
      }

      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({}));
      return;
    } catch {
      console.log("Erro");
      response.writeHead(400, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "Invalid JSON" }));
    }
  });
}
