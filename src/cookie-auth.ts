import * as http from "http";
import * as path from "path";
import * as fs from "fs";
import { execSync, spawn, ChildProcess } from "child_process";
import WebSocket from "ws";
import { saveCookies } from "./alexa-web-client.js";

const ALEXA_LOGIN_URL =
  "https://www.amazon.com/ap/signin?openid.pape.max_auth_age=0&openid.return_to=https%3A%2F%2Falexa.amazon.com&openid.identity=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0%2Fidentifier_select&openid.assoc_handle=amzn_dp_project_dee_ios&openid.mode=checkid_setup&openid.claimed_id=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0%2Fidentifier_select&openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0";

const CDP_PORT = 9222;

function findChrome(): string {
  if (process.env["CHROME_PATH"]) return process.env["CHROME_PATH"];

  if (process.platform === "win32") {
    const paths = [
      path.join(process.env["PROGRAMFILES"] || "", "Google/Chrome/Application/chrome.exe"),
      path.join(process.env["PROGRAMFILES(X86)"] || "", "Google/Chrome/Application/chrome.exe"),
      path.join(process.env["LOCALAPPDATA"] || "", "Google/Chrome/Application/chrome.exe"),
    ];
    for (const p of paths) {
      if (fs.existsSync(p)) return p;
    }
  } else if (process.platform === "darwin") {
    const p = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    if (fs.existsSync(p)) return p;
  } else {
    try {
      return execSync("which google-chrome || which chromium-browser || which chromium", {
        encoding: "utf-8",
      }).trim();
    } catch {}
  }

  throw new Error(
    "Chrome not found. Install Google Chrome or set CHROME_PATH environment variable."
  );
}

function cdpGet(urlPath: string): Promise<any> {
  return new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${CDP_PORT}${urlPath}`, (res) => {
        let data = "";
        res.on("data", (chunk: string) => (data += chunk));
        res.on("end", () => {
          try { resolve(JSON.parse(data)); } catch { resolve(data); }
        });
      })
      .on("error", reject);
  });
}

function cdpCommand(wsUrl: string, method: string, params: any = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 100000);
    const ws = new WebSocket(wsUrl);

    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error("CDP command timed out"));
    }, 10000);

    ws.on("open", () => {
      ws.send(JSON.stringify({ id, method, params }));
    });

    ws.on("message", (raw: WebSocket.Data) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id === id) {
        clearTimeout(timeout);
        ws.close();
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    ws.on("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function waitForCdp(maxWait = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWait) {
    try {
      await cdpGet("/json/version");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("Chrome DevTools Protocol not available");
}

const LANDING_PAGE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Alexa MCP - Sign In</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Amazon Ember', 'Helvetica Neue', Arial, sans-serif;
      display: flex; justify-content: center; align-items: center;
      height: 100vh; background: #f0f0f0;
    }
    .card {
      text-align: center; padding: 48px 40px; border-radius: 14px;
      max-width: 440px; width: 90%;
      background: linear-gradient(135deg, #FF9900 0%, #FF8C00 100%);
      box-shadow: 0 8px 24px rgba(255, 153, 0, 0.3);
      color: #fff;
    }
    .card h1 { font-size: 26px; margin-bottom: 12px; font-weight: 700; }
    .card p { font-size: 15px; margin-bottom: 24px; opacity: 0.95; line-height: 1.5; }
    .card .sub { font-size: 12px; opacity: 0.8; margin-top: 20px; }
    .btn {
      display: inline-block; background: #232f3e; color: #fff;
      padding: 14px 36px; text-decoration: none; border-radius: 8px;
      font-size: 17px; font-weight: 600; border: none; cursor: pointer;
      transition: background 0.2s;
    }
    .btn:hover { background: #37475a; }
    .status { margin-top: 20px; font-size: 14px; }
    .spinner {
      display: none; margin: 20px auto 0;
      width: 32px; height: 32px; border: 3px solid rgba(255,255,255,0.3);
      border-top-color: #fff; border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .success { display: none; }
    .success h1 { font-size: 48px; margin-bottom: 16px; }
  </style>
</head>
<body>
  <div class="card" id="card-signin">
    <h1>Alexa MCP</h1>
    <p>Sign in with your Amazon account to connect your Alexa devices to Claude.</p>
    <button class="btn" onclick="launch()">Sign in with Amazon</button>
    <div class="spinner" id="spinner"></div>
    <p class="status" id="status"></p>
    <p class="sub">Your credentials go directly to Amazon. This tool only captures the session cookies returned.</p>
  </div>

  <div class="card success" id="card-success">
    <h1>&#10004;</h1>
    <h1>Connected!</h1>
    <p>Your Alexa MCP server is now authenticated. You can close this window.</p>
    <p class="sub" id="cookie-count"></p>
  </div>

  <script>
    async function launch() {
      document.querySelector('.btn').style.display = 'none';
      document.getElementById('spinner').style.display = 'block';
      document.getElementById('status').textContent = 'Opening Amazon sign-in...';

      try {
        const res = await fetch('/launch');
        const data = await res.json();
        if (data.ok) {
          document.getElementById('status').textContent = 'Sign in with Amazon in the Chrome window, then come back here.';
          pollStatus();
        } else {
          document.getElementById('status').textContent = 'Error: ' + (data.error || 'Failed to launch Chrome');
          document.querySelector('.btn').style.display = 'inline-block';
          document.getElementById('spinner').style.display = 'none';
        }
      } catch(e) {
        document.getElementById('status').textContent = 'Error: ' + e.message;
        document.querySelector('.btn').style.display = 'inline-block';
        document.getElementById('spinner').style.display = 'none';
      }
    }

    async function pollStatus() {
      while (true) {
        await new Promise(r => setTimeout(r, 1000));
        try {
          const res = await fetch('/status');
          const data = await res.json();
          if (data.done) {
            document.getElementById('card-signin').style.display = 'none';
            document.getElementById('card-success').style.display = 'block';
            document.getElementById('cookie-count').textContent = data.count + ' cookies captured';
            return;
          }
        } catch { return; }
      }
    }
  </script>
</body>
</html>`;

export async function startCookieCapture(port = 3000): Promise<void> {
  const chromePath = findChrome();
  let status = { done: false, count: 0 };
  let chrome: ChildProcess | null = null;

  const server = http.createServer(async (req, res) => {
    const reqUrl = req.url || "/";

    if (reqUrl === "/" || reqUrl === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(LANDING_PAGE);
      return;
    }

    if (reqUrl === "/launch") {
      res.writeHead(200, { "Content-Type": "application/json" });

      if (chrome) {
        res.end(JSON.stringify({ ok: true, message: "Already launched" }));
        return;
      }

      const tmpDir = path.join(
        process.env["TEMP"] || process.env["TMPDIR"] || "/tmp",
        "alexa-mcp-chrome-" + Date.now()
      );

      try {
        chrome = spawn(chromePath, [
          `--remote-debugging-port=${CDP_PORT}`,
          `--user-data-dir=${tmpDir}`,
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-features=TranslateUI",
          "--window-size=500,750",
          ALEXA_LOGIN_URL,
        ], { detached: false, stdio: "ignore" });

        chrome.on("exit", () => {
          chrome = null;
          try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        });

        res.end(JSON.stringify({ ok: true }));
        console.log("Chrome launched. Waiting for sign-in...");

        // Start monitoring in the background
        monitorLogin(tmpDir).catch((err) => {
          console.error("Monitor error:", err.message);
        });
      } catch (err: any) {
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
      return;
    }

    if (reqUrl === "/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(status));
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  async function monitorLogin(tmpDir: string): Promise<void> {
    try {
      await waitForCdp();
    } catch {
      console.error("Could not connect to Chrome.");
      return;
    }

    for (let i = 0; i < 600; i++) {
      await new Promise((r) => setTimeout(r, 500));

      try {
        const targets = await cdpGet("/json");
        if (!Array.isArray(targets) || targets.length === 0) return;

        const page = targets.find(
          (t: any) => t.type === "page" && t.url?.includes("alexa.amazon.com") && !t.url.includes("/ap/signin")
        );

        if (page) {
          console.log("Sign-in detected! Capturing cookies...");
          const result = await cdpCommand(page.webSocketDebuggerUrl, "Network.getAllCookies");
          const cookies = (result.cookies || []).filter(
            (c: any) => c.domain.includes("amazon.com") || c.domain.includes("alexa.amazon.com")
          );

          if (cookies.length === 0) {
            console.error("No Amazon cookies found.");
            return;
          }

          const cookieStr = cookies.map((c: any) => `${c.name}=${c.value}`).join("; ");
          const csrfCookie = cookies.find((c: any) => c.name === "csrf");
          saveCookies({ cookies: cookieStr, csrf: csrfCookie?.value || "" });

          status = { done: true, count: cookies.length };
          console.log(`\n✓ Authentication successful! ${cookies.length} cookies captured.`);
          console.log("You can now use the Alexa MCP server with Claude.\n");

          if (chrome) chrome.kill();

          setTimeout(() => {
            server.close();
            process.exit(0);
          }, 5000);
          return;
        }
      } catch {}
    }

    console.error("Timed out waiting for sign-in (5 minutes).");
  }

  server.listen(port, async () => {
    console.log(`\nAlexa MCP - Sign in at: http://localhost:${port}\n`);
    const open = (await import("open")).default;
    await open(`http://localhost:${port}`);
  });
}
