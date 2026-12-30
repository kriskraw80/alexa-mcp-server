# Alexa MCP Server — ToDo

Next #: 7

## Open
- #1 (2026-12-30) Kris: try an announcement, a light and a routine in a new Code session. These are the only features not confirmed; fix anything that fails.
- #2 (2026-12-30) Waiting on Anthropic's answer to Kris's email (is the plugin eligible under policy 3.F?). On a yes: prepare the submission at https://claude.ai/directory/manage as a Plugin bundle, for her approval.
- #3 (2026-12-30) After 6:21 PM Eastern, check signed out that https://www.npmjs.com/package/alexa-mcp-server shows 1.1.0 (npm's saved copy showed 1.0.2 until then).
- #4 (2026-12-30) Offered, not decided: split plugin/server/index.mjs into files under 256 KiB so automatic checks can read them.
- #5 (2026-12-30) Offered, not decided: short demo video for reviewers (install, sign-in, one command; no email, address or device details in shot).
- #6 (2026-12-30) Kris: walkthrough 2, the npm install as a new user (turn the plugin off, delete the saved sign-in, `claude mcp add --scope user alexa -- npx -y alexa-mcp-server`). Afterwards keep only one of the two versions.

## Done (continued)
- #4 Submit to MCP Server Registry — DONE 2026-12-30 (published as io.github.kriskraw80/alexa-mcp-server)

## Done
- #1 Test cookie auth end-to-end with Kris's Alexa account — DONE 2026-12-30 (CDP-based flow: 22 cookies captured, 16 devices found)
- #2 Publish to npm as `alexa-mcp-server@1.0.0` — DONE 2026-12-30 (npm user: kriskraw)
- #3 Submit to MCP registry — DONE 2026-12-30 (server.json + mcpName created; publish pending interactive GitHub login)
