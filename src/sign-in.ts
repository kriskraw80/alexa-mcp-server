import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { saveSession } from "./session-store.js";

const SIGN_IN_URL =
  "https://www.amazon.com/ap/signin?openid.pape.max_auth_age=0&openid.return_to=https%3A%2F%2Falexa.amazon.com&openid.identity=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0%2Fidentifier_select&openid.assoc_handle=amzn_dp_project_dee_ios&openid.mode=checkid_setup&openid.claimed_id=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0%2Fidentifier_select&openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0";
const COOKIE_URLS = ["https://alexa.amazon.com/", "https://www.amazon.com/"];
const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000;
const PROFILE_PREFIX = "alexa-mcp-sign-in-";

export type SignInStatus =
  | { state: "idle" }
  | { state: "waiting" }
  | { state: "done" }
  | { state: "failed"; reason: string };

let status: SignInStatus = { state: "idle" };
let current: Promise<void> | null = null;
let openWindow: { browser: ChildProcess; exited: Promise<void>; profileDir: string } | null = null;

export function getSignInStatus(): SignInStatus {
  return status;
}

function findBrowser(): string {
  const custom = process.env["CHROME_PATH"];
  if (custom) return custom;

  let candidates: string[];
  if (process.platform === "win32") {
    const roots = [process.env["PROGRAMFILES"], process.env["PROGRAMFILES(X86)"], process.env["LOCALAPPDATA"]];
    candidates = ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"].flatMap((exe) =>
      roots.filter((root): root is string => !!root).map((root) => path.join(root, exe))
    );
  } else if (process.platform === "darwin") {
    candidates = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ];
  } else {
    candidates = (process.env["PATH"] || "")
      .split(":")
      .flatMap((dir) =>
        ["google-chrome", "chromium", "chromium-browser", "microsoft-edge"].map((exe) => path.join(dir, exe))
      );
  }

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("Google Chrome or Microsoft Edge is needed to sign in. Install one, or set CHROME_PATH.");
  }
  return found;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readDebugPort(profileDir: string): Promise<number> {
  const file = path.join(profileDir, "DevToolsActivePort");
  for (let i = 0; i < 60; i++) {
    if (fs.existsSync(file)) {
      const port = Number(fs.readFileSync(file, "utf8").split("\n")[0]);
      if (port) return port;
    }
    await sleep(500);
  }
  throw new Error("The sign-in window did not start.");
}

function devToolsCall(wsUrl: string, method: string, params: object): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("The sign-in window did not respond."));
    }, 10000);
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method, params }));
    socket.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Lost contact with the sign-in window."));
    };
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== 1) return;
      clearTimeout(timer);
      socket.close();
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    };
  });
}

async function captureSession(port: number, browser: ChildProcess): Promise<void> {
  const deadline = Date.now() + SIGN_IN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(1000);
    if (browser.exitCode !== null) throw new Error("The sign-in window was closed before sign-in finished.");

    let cookies: Array<{ name: string; value: string }>;
    try {
      const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as any[];
      const page = targets.find(
        (target) => target.type === "page" && URL.canParse(target.url) && new URL(target.url).hostname === "alexa.amazon.com"
      );
      if (!page) continue;
      cookies = (await devToolsCall(page.webSocketDebuggerUrl, "Network.getCookies", { urls: COOKIE_URLS })).cookies;
    } catch {
      continue;
    }

    const csrf = cookies.find((cookie) => cookie.name === "csrf")?.value;
    if (!csrf || !cookies.some((cookie) => cookie.name === "at-main")) continue;
    saveSession(cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; "), csrf);
    return;
  }
  throw new Error("Sign-in timed out after 10 minutes.");
}

// The temporary profile holds the signed-in Amazon session, so it must not be left behind.
export async function closeSignInWindow(): Promise<void> {
  if (!openWindow) return;
  const { browser, exited, profileDir } = openWindow;
  browser.kill();
  await Promise.race([exited, sleep(5000)]);
  await fs.promises.rm(profileDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
  openWindow = null;
}

function removeOldProfiles(): void {
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith(PROFILE_PREFIX)) continue;
    const dir = path.join(os.tmpdir(), name);
    try {
      if (Date.now() - fs.statSync(dir).birthtimeMs > SIGN_IN_TIMEOUT_MS + 60000) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {}
  }
}

async function runSignIn(): Promise<void> {
  const browserPath = findBrowser();
  removeOldProfiles();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
  const browser = spawn(
    browserPath,
    [
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=520,780",
      SIGN_IN_URL,
    ],
    { stdio: "ignore" }
  );
  const exited = new Promise<void>((resolve) => browser.once("exit", () => resolve()));

  openWindow = { browser, exited, profileDir };

  try {
    await new Promise<void>((resolve, reject) => {
      browser.once("spawn", resolve);
      browser.once("error", reject);
    });
    await captureSession(await readDebugPort(profileDir), browser);
  } finally {
    await closeSignInWindow();
  }
}

export function startSignIn(): Promise<void> {
  if (current) return current;
  status = { state: "waiting" };
  current = runSignIn()
    .then(() => {
      status = { state: "done" };
    })
    .catch((error: Error) => {
      status = { state: "failed", reason: error.message };
      throw error;
    })
    .finally(() => {
      current = null;
    });
  return current;
}
