import * as path from "path";
import * as os from "os";
import * as fs from "fs";

export interface AlexaConfig {
  clientId: string;
  clientSecret: string;
  refreshToken?: string;
  accessToken?: string;
  tokenExpiry?: number;
}

const CONFIG_DIR = path.join(os.homedir(), ".alexa-mcp");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

export function getConfigDir(): string {
  return CONFIG_DIR;
}

export function loadConfig(): AlexaConfig | null {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return null;
    const data = fs.readFileSync(CONFIG_FILE, "utf-8");
    return JSON.parse(data) as AlexaConfig;
  } catch {
    return null;
  }
}

export function saveConfig(config: AlexaConfig): void {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
}

export const AMAZON_AUTH_URL = "https://www.amazon.com/ap/oa";
export const AMAZON_TOKEN_URL = "https://api.amazon.com/auth/o2/token";
export const ALEXA_API_BASE = "https://api.amazonalexa.com";
export const ALEXA_API_NA = "https://api.amazonalexa.com";
export const REDIRECT_URI = "http://localhost:3000/callback";

export const ALEXA_SCOPES = [
  "profile",
].join(" ");
