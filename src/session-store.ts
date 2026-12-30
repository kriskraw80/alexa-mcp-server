import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface AmazonSession {
  cookies: string;
  csrf: string;
  savedAt: number;
}

type Protection = "dpapi" | "keychain" | "file-permissions";

interface StoredSession {
  protection: Protection;
  data: string;
}

const KEYCHAIN_SERVICE = "alexa-mcp-server";

function configDir(): string {
  return process.env["ALEXA_MCP_HOME"] || path.join(os.homedir(), ".alexa-mcp");
}

function sessionFile(): string {
  return path.join(configDir(), "session.json");
}

function legacyFile(): string {
  return path.join(configDir(), "cookies.json");
}

function runDpapi(operation: "Protect" | "Unprotect", base64: string): string {
  const script =
    "Add-Type -AssemblyName System.Security;" +
    "$in=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());" +
    `$out=[Security.Cryptography.ProtectedData]::${operation}($in,$null,'CurrentUser');` +
    "[Console]::Out.Write([Convert]::ToBase64String($out))";
  return execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { input: base64, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }
  ).trim();
}

function readKeychainKey(): Buffer | null {
  try {
    const hex = execFileSync(
      "security",
      ["find-generic-password", "-a", os.userInfo().username, "-s", KEYCHAIN_SERVICE, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    ).trim();
    return Buffer.from(hex, "hex");
  } catch {
    return null;
  }
}

function createKeychainKey(): Buffer {
  const key = randomBytes(32);
  execFileSync(
    "security",
    ["add-generic-password", "-U", "-a", os.userInfo().username, "-s", KEYCHAIN_SERVICE, "-w", key.toString("hex")],
    { stdio: "ignore" }
  );
  return key;
}

function encrypt(plain: string): StoredSession {
  if (process.platform === "win32") {
    return { protection: "dpapi", data: runDpapi("Protect", Buffer.from(plain, "utf8").toString("base64")) };
  }
  if (process.platform === "darwin") {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", readKeychainKey() ?? createKeychainKey(), iv);
    const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return { protection: "keychain", data: Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64") };
  }
  return { protection: "file-permissions", data: Buffer.from(plain, "utf8").toString("base64") };
}

function decrypt(stored: StoredSession): string {
  if (stored.protection === "dpapi") {
    return Buffer.from(runDpapi("Unprotect", stored.data), "base64").toString("utf8");
  }
  if (stored.protection === "keychain") {
    const key = readKeychainKey();
    if (!key) throw new Error("Keychain entry missing");
    const raw = Buffer.from(stored.data, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  }
  return Buffer.from(stored.data, "base64").toString("utf8");
}

export function saveSession(cookies: string, csrf: string): AmazonSession {
  const session: AmazonSession = { cookies, csrf, savedAt: Date.now() };
  fs.mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(sessionFile(), JSON.stringify(encrypt(JSON.stringify(session))), { mode: 0o600 });
  fs.rmSync(legacyFile(), { force: true });
  return session;
}

export function loadSession(): AmazonSession | null {
  if (fs.existsSync(sessionFile())) {
    try {
      return JSON.parse(decrypt(JSON.parse(fs.readFileSync(sessionFile(), "utf8"))));
    } catch {
      return null;
    }
  }
  if (fs.existsSync(legacyFile())) {
    const old = JSON.parse(fs.readFileSync(legacyFile(), "utf8"));
    return saveSession(old.cookies, old.csrf || "");
  }
  return null;
}

export function deleteSession(): void {
  fs.rmSync(sessionFile(), { force: true });
  fs.rmSync(legacyFile(), { force: true });
}
