# Alexa MCP Server

MCP (Model Context Protocol) server that lets Claude control Amazon Alexa devices and services. Distributable npm package — users install it, provide their own Amazon credentials, and add it to their Claude MCP config.

## Project Layout

```
Alexa MCP/
├── src/
│   ├── index.ts            # Main MCP server (stdio transport, registers all tools)
│   ├── alexa-web-client.ts # Unofficial cookie-based Alexa web API client (device control)
│   ├── alexa-client.ts     # Official Alexa API client (OAuth, currently profile-only scope)
│   ├── auth.ts             # CLI auth tool (OAuth flow + proxy cookie capture)
│   ├── cookie-auth.ts      # Proxy-based Amazon login for automatic cookie capture
│   └── config.ts           # Config management (~/.alexa-mcp/config.json)
├── package.json
├── tsconfig.json
├── README.md
├── LICENSE (MIT)
└── PRIVACY.md
```

## Build & Run

```bash
npm install
npm run build        # tsc → dist/
npm start            # run MCP server (stdio)
npm run auth         # run OAuth auth flow (ts-node)
```

**Bins**: `alexa-mcp` (server), `alexa-mcp-auth` (auth CLI)

## Architecture — Dual API Approach

**Official API (OAuth)** — `alexa-client.ts`
- Login with Amazon (LWA) OAuth 2.0
- Currently limited to `profile` scope (Alexa-specific scopes like `alexa::household:lists:read` require a fully deployed Custom Skill with Lambda backend)
- Tokens stored in `~/.alexa-mcp/config.json`
- LWA Security Profile: "Voice Assistant MCP Bridge"

**Unofficial Web API (cookies)** — `alexa-web-client.ts`
- Cookie-based auth against `alexa.amazon.com` (same approach as Home Assistant / alexa-remote2)
- Used for: device discovery, device control, media playback, announcements, TTS, smart home control, lists, reminders, timers, routines
- Cookies stored in `~/.alexa-mcp/cookies.json`
- Auth via `alexa-mcp-auth --cookies` (opens Amazon-orange landing page at localhost:3000, launches Chrome via CDP to Amazon login, captures cookies automatically)

**The MCP server (`index.ts`) uses the web client** for all tools because Amazon has no official API for controlling Alexa devices from external third-party apps.

## Auth Flow

1. `alexa-mcp-auth` — OAuth flow: starts Express on port 3000, opens Amazon login, exchanges code for tokens
2. `alexa-mcp-auth --cookies` — CDP-based capture: starts a local server on port 3000 showing an Amazon-orange styled landing page with "Sign in with Amazon" button. Clicking it launches Chrome (via `--remote-debugging-port=9222`) to Amazon's real login page. User signs in normally. The server monitors Chrome via DevTools Protocol, detects navigation to alexa.amazon.com, then calls `Network.getAllCookies` to capture all cookies (including httpOnly: `at-main`, `sess-at-main`, `session-token`, `sst-main`). Requires Chrome (or set `CHROME_PATH`). Depends on `ws` package for WebSocket CDP communication.

**OAuth callback URL**: `http://localhost:3000/callback`
**Cookie capture URL**: `http://localhost:3000`

## Amazon Developer Console

- LWA Security Profile: "Voice Assistant MCP Bridge"
- Client ID: `amzn1.application-oa2-client.2b5593491d6f4f71a84569d39896617a`
- Alexa Smart Home Skill: "MCP Bridge" (Skill ID: `amzn1.ask.skill.7a9b4d7a-197c-4562-bc12-6366abf69aec`)
- Skill Messaging Client Id: `amzn1.application-oa2-client.b951ce2dfb1a4954b00acb63e481b83b`
- "Send Alexa Events" permission enabled on the skill

## MCP Tools (registered in index.ts)

| Tool | Description |
|------|-------------|
| list_devices | List Echo devices |
| list_smart_home_devices | List smart home devices (lights, plugs, etc.) |
| get_device_state | Get playback state of an Echo |
| control_smart_home | Control smart home device (on/off, brightness, color) |
| set_volume | Set Echo volume (0-100) |
| media_control | Play/pause/stop/next/previous |
| announce | Announce text on Echo devices |
| speak | TTS on a specific Echo |
| get_lists / get_list_items / add_list_item / delete_list_item | Shopping & to-do lists |
| get_reminders / create_reminder / delete_reminder | Reminders |
| get_timers / create_timer | Timers |
| get_routines / trigger_routine | Alexa routines |

## Key Dependencies

- `@modelcontextprotocol/sdk ^1.12.1` — MCP protocol
- `express ^5.1.0` — local auth server
- `open ^10.1.2` — open browser for auth
- `ws ^8.x` — WebSocket client for Chrome DevTools Protocol
- `zod ^3.24.4` — schema validation
- TypeScript 5.8, ES2022 target, Node16 modules

## Deployment Plan

1. Publish to npm as `alexa-mcp-server`
2. Submit PR to `github.com/anthropics/mcp-registry`

## Gotchas

- Amazon's official Alexa APIs are designed for the Alexa ecosystem to control third-party devices, NOT for third parties to control Alexa — all community tools use unofficial cookie-based approaches
- Alexa-specific OAuth scopes (`alexa::household:lists:read`, etc.) require a Custom Skill + Lambda; they fail with "unknown scope" on a plain LWA Security Profile
- The web API cookies expire periodically; users need to re-run `--cookies` when they get 401/403
- Security Profile names cannot contain "Alexa" or "Amazon" (reserved keywords)
- Port 3000 must be free for the auth flow
