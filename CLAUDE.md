# Alexa MCP Server

MCP (Model Context Protocol) server that lets Claude control Amazon Alexa devices and services. Distributable npm package — users install it, provide their own Amazon credentials, and add it to their Claude MCP config.

## Project Layout

- `src/index.ts` - MCP server (stdio), registers the 22 tools with titles and safety annotations
- `src/alexa-web-client.ts` - client for Amazon's unofficial Alexa web API
- `src/sign-in.ts` - opens Amazon's sign-in page in a temporary Chrome/Edge profile and reads the session cookies over DevTools
- `src/session-store.ts` - saves the session in `~/.alexa-mcp/session.json` (DPAPI on Windows, Keychain key on macOS, 0600 file on Linux); `ALEXA_MCP_HOME` overrides the folder
- `src/auth.ts` - `alexa-mcp-auth` command: sign-in by default, `--oauth` for the optional developer OAuth (port 3000)
- `src/alexa-client.ts`, `src/config.ts` - official API client, used only by the OAuth mode
- `plugin/` - the Claude plugin `voice-home-control`; `plugin/server/index.mjs` is generated, never edit it
- `.claude-plugin/marketplace.json` - marketplace `kriskraw-tools`, so the repo itself can be added as a marketplace
- `server.json` - MCP Registry entry

## Build & Test

```bash
npm install
npm run build          # tsc -> dist/ (npm package)
npm run build:plugin   # build + bundle into plugin/server/index.mjs
claude plugin validate ./plugin --strict
```

Bump the version in `package.json`, `server.json`, `plugin/.claude-plugin/plugin.json` and `src/index.ts` together. Needs Node 22+.

## Fresh data only

Never cache or save Amazon data (devices, lists, reminders, routines). Every tool call fetches it again, and the server instructions tell Claude not to reuse earlier results. Only the sign-in session is saved.

## How sign-in works

Any tool call without a valid session opens the sign-in window and returns at once; the user signs in and asks again. The window stays up to 10 minutes and its temporary profile is deleted afterwards. A plain-text `cookies.json` from 1.0.x is converted on first use.

## Amazon Developer Console

- LWA Security Profile: "Voice Assistant MCP Bridge"
- Client ID: `amzn1.application-oa2-client.2b5593491d6f4f71a84569d39896617a`
- Alexa Smart Home Skill: "MCP Bridge" (Skill ID: `amzn1.ask.skill.7a9b4d7a-197c-4562-bc12-6366abf69aec`)
- Skill Messaging Client Id: `amzn1.application-oa2-client.b951ce2dfb1a4954b00acb63e481b83b`
- "Send Alexa Events" permission enabled on the skill

## Distribution

- **npm**: published as `alexa-mcp-server@1.1.0` (public, npm user `kriskraw`). `npm publish` needs Kris's two-factor approval in a browser, so she runs it. After a release the signed-out npm page can show the old version for up to 4 hours
- **GitHub**: [https://github.com/kriskraw80/alexa-mcp-server](https://github.com/kriskraw80/alexa-mcp-server) (**public**: everything committed here, including these notes, is visible to anyone)
- **MCP Registry**: published as `io.github.kriskraw80/alexa-mcp-server` at [https://registry.modelcontextprotocol.io](https://registry.modelcontextprotocol.io). Lists 1.1.0 as latest. To update: `mcp-publisher login github`, then `publish` straight after (the sign-in expires quickly)
- **Anthropic directory (claude.ai connectors)**: NOT listed. Submit at [https://claude.ai/directory/manage](https://claude.ai/directory/manage). Rules ([policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy), [connector submission](https://claude.com/docs/connectors/building/submission), [plugin submission](https://claude.com/docs/plugins/submit)):
  - Policy 3.F: developers must verify they own or control any API endpoint the software connects to. Amazon's private Alexa API does not meet this; the pages do not mention unofficial APIs or cookie auth by name.
  - Remote servers that need sign-in must use OAuth 2.0. Local (stdio) servers cannot be submitted alone or as MCPB, only inside a plugin ("Plugin bundle", GitHub repo, public by listing time).
  - Every tool needs a title and a `readOnlyHint` or `destructiveHint` annotation.
  - A plugin name that matches a known brand is held for a reviewer, and `mcp`/`claude` are reserved, hence `voice-home-control`. The bundle is over 256 KiB, which also means a reviewer hold.
  - The plugin runs in Claude Code, the desktop Code tab and local Cowork; not desktop Chat, claude.ai web or mobile.
- **alexa.kriskraw.com**: DNS points at the house (alias of kriskraw.com); nothing is deployed and server1 has no nginx block for it.

## Gotchas

- `at-main` and the other captured cookies are httpOnly, so a web page cannot read them; a hosted version would need users to hand over their full Amazon session
- Amazon's official Alexa APIs are designed for the Alexa ecosystem to control third-party devices, NOT for third parties to control Alexa — all community tools use unofficial cookie-based approaches
- Alexa-specific OAuth scopes (`alexa::household:lists:read`, etc.) require a Custom Skill + Lambda; they fail with "unknown scope" on a plain LWA Security Profile
- Security Profile names cannot contain "Alexa" or "Amazon" (reserved keywords)
- Port 3000 must be free for `alexa-mcp-auth --oauth`
- Smart home devices come from `/nexus/v1/graphql` and lists from `www.amazon.com/alexashoppinglists/api/v2`; the old `/api/phoenix` list and `/api/namedLists` no longer answer
- Unzipping `mcp-publisher` in this folder overwrites README.md and LICENSE
