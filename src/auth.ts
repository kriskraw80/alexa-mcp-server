#!/usr/bin/env node

import express from "express";
import {
  AMAZON_AUTH_URL,
  AMAZON_TOKEN_URL,
  ALEXA_SCOPES,
  REDIRECT_URI,
  AlexaConfig,
  loadConfig,
  saveConfig,
  getConfigDir,
} from "./config.js";
import { saveCookies } from "./alexa-web-client.js";
import { startCookieCapture } from "./cookie-auth.js";

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    console.log(`
Alexa MCP Server - Authentication Setup

Usage:
  alexa-mcp-auth --cookies          Capture Alexa session cookies (recommended)
  alexa-mcp-auth                    Interactive OAuth setup
  alexa-mcp-auth --client-id ID --client-secret SECRET
                                    Non-interactive OAuth setup

Cookie Auth (recommended — enables device control):
  1. Run: alexa-mcp-auth --cookies
  2. Sign in at alexa.amazon.com in a separate tab
  3. Copy cookies from DevTools and paste into the form
  4. Done! Cookies saved to ~/.alexa-mcp/cookies.json

OAuth Setup (optional — for future official API features):
  1. Go to https://developer.amazon.com/loginwithamazon/console/site/lwa/overview.html
  2. Create a Security Profile (or use existing)
  3. Under Web Settings, add:
     - Allowed Origin: http://localhost:3000
     - Allowed Return URL: http://localhost:3000/callback
  4. Run this command with your Client ID and Client Secret
  5. A browser window will open — sign in with your Amazon account
  6. Done! Your tokens are saved to ~/.alexa-mcp/config.json
`);
    process.exit(0);
  }

  let clientId = "";
  let clientSecret = "";

  const idIdx = args.indexOf("--client-id");
  const secretIdx = args.indexOf("--client-secret");

  if (idIdx >= 0 && secretIdx >= 0) {
    clientId = args[idIdx + 1];
    clientSecret = args[secretIdx + 1];
  } else {
    const existing = loadConfig();
    if (existing?.clientId && existing?.clientSecret) {
      console.log("Found existing config. Re-authenticating...");
      clientId = existing.clientId;
      clientSecret = existing.clientSecret;
    } else {
      console.log("Alexa MCP Server - First Time Setup\n");
      console.log("You need a Login with Amazon Security Profile.");
      console.log(
        "Create one at: https://developer.amazon.com/loginwithamazon/console/site/lwa/overview.html\n"
      );

      const readline = await import("readline");
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });

      clientId = await new Promise<string>((resolve) =>
        rl.question("Client ID: ", resolve)
      );
      clientSecret = await new Promise<string>((resolve) =>
        rl.question("Client Secret: ", resolve)
      );
      rl.close();
    }
  }

  if (args.includes("--cookies")) {
    await cookieAuth();
    return;
  }

  if (!clientId || !clientSecret) {
    console.error("Error: Client ID and Client Secret are required.");
    process.exit(1);
  }

  const config: AlexaConfig = { clientId, clientSecret };
  saveConfig(config);

  const authUrl = new URL(AMAZON_AUTH_URL);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("scope", ALEXA_SCOPES);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", REDIRECT_URI);

  const app = express();
  const port = 3000;

  const server = app.listen(port, async () => {
    console.log(`\nOpening browser for Amazon login...`);
    console.log(`If the browser doesn't open, go to:\n${authUrl.toString()}\n`);

    const open = (await import("open")).default;
    await open(authUrl.toString());
  });

  app.get("/callback", async (req, res) => {
    const code = req.query.code as string;
    const error = req.query.error as string;

    if (error) {
      res.send(
        `<h1>Authentication Failed</h1><p>${error}</p><p>You can close this window.</p>`
      );
      console.error(`Authentication failed: ${error}`);
      server.close();
      process.exit(1);
    }

    if (!code) {
      res.send(
        `<h1>Error</h1><p>No authorization code received.</p><p>You can close this window.</p>`
      );
      server.close();
      process.exit(1);
    }

    try {
      const params = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        client_secret: clientSecret,
      });

      const tokenResponse = await fetch(AMAZON_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });

      if (!tokenResponse.ok) {
        const text = await tokenResponse.text();
        throw new Error(
          `Token exchange failed (${tokenResponse.status}): ${text}`
        );
      }

      const tokenData = (await tokenResponse.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
        token_type: string;
      };

      config.accessToken = tokenData.access_token;
      config.refreshToken = tokenData.refresh_token;
      config.tokenExpiry = Date.now() + tokenData.expires_in * 1000 - 60000;
      saveConfig(config);

      res.send(`
        <html>
          <body style="font-family: system-ui; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background: #f0f0f0;">
            <div style="text-align: center; padding: 40px; background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
              <h1 style="color: #2e7d32;">&#10004; Authentication Successful!</h1>
              <p>Your Alexa MCP Server is now connected.</p>
              <p>You can close this window.</p>
              <p style="color: #666; font-size: 0.9em;">Config saved to: ${getConfigDir()}</p>
            </div>
          </body>
        </html>
      `);

      console.log("\n✓ Authentication successful!");
      console.log(`Config saved to: ${getConfigDir()}`);
      console.log(
        "\nYou can now use the Alexa MCP server with Claude Desktop or Claude Code."
      );
      console.log(
        'Add it to your MCP config with: "alexa-mcp-server" or "npx alexa-mcp-server"'
      );

      setTimeout(() => {
        server.close();
        process.exit(0);
      }, 2000);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.send(
        `<h1>Error</h1><p>${message}</p><p>You can close this window.</p>`
      );
      console.error(`Error: ${message}`);
      server.close();
      process.exit(1);
    }
  });
}

async function cookieAuth() {
  await startCookieCapture(3000);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
