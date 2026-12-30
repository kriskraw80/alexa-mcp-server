# Alexa MCP Server

An MCP (Model Context Protocol) server that lets Claude AI control your Amazon Alexa devices and services. Control smart home devices, make announcements, manage lists, set reminders, and more — all through natural language in Claude.

## Features

| Category | Tools |
|---|---|
| **Echo Devices** | `list_devices` — List all Echo devices |
| **Smart Home** | `list_smart_home_devices`, `control_smart_home` — Discover & control smart home devices |
| **Device State** | `get_device_state` — Get playback state of an Echo |
| **Volume** | `set_volume` — Adjust Echo volume (0-100) |
| **Media** | `media_control` — Play, pause, stop, next, previous, shuffle, repeat |
| **Announcements** | `announce` — Speak text on one or all Echo devices |
| **Text-to-Speech** | `speak` — Make a specific Echo say something |
| **Lists** | `get_lists`, `get_list_items`, `add_list_item`, `delete_list_item` |
| **Reminders** | `get_reminders`, `create_reminder`, `delete_reminder` |
| **Timers** | `get_timers`, `create_timer` |
| **Routines** | `get_routines`, `trigger_routine` |

## Prerequisites

- Node.js 18 or later
- An Amazon account with Alexa devices
- A web browser (for authentication)

## Setup

### 1. Install

```bash
npm install -g alexa-mcp-server
```

### 2. Authenticate

This server uses session cookies from alexa.amazon.com to control your Alexa devices (the same approach used by Home Assistant and other community tools — Amazon does not offer an official API for external device control).

```bash
alexa-mcp-auth --cookies
```

This opens a page with a **Sign in with Amazon** button. Click it, and a Chrome window opens to Amazon's real sign-in page. Sign in normally — your cookies are captured automatically. No DevTools or manual copy-pasting required.

**Requirements**: Google Chrome must be installed. You can set a custom path with `CHROME_PATH` environment variable.

Your cookies are saved to `~/.alexa-mcp/cookies.json`.

### 3. Add to Claude

#### Claude Desktop

Add to your Claude Desktop config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "alexa": {
      "command": "npx",
      "args": ["alexa-mcp-server"]
    }
  }
}
```

#### Claude Code

```bash
claude mcp add alexa -- npx alexa-mcp-server
```

## Usage Examples

Once connected, you can ask Claude things like:

- "What Alexa devices do I have?"
- "Turn off the living room lights"
- "Set the bedroom light to blue at 50% brightness"
- "Make an announcement on all Echo devices: dinner is ready"
- "Have the kitchen Echo say 'time to go'"
- "Add milk to my shopping list"
- "Set a 10-minute timer on the bedroom Echo"
- "Set a reminder to call mom tomorrow at 3pm"
- "What routines do I have? Run the goodnight routine"
- "Pause the music on my living room Echo"
- "Set the volume to 30 on the office Echo"

## Re-authentication

Amazon session cookies expire periodically. When you get authentication errors, re-run:

```bash
alexa-mcp-auth --cookies
```

## Optional: OAuth Setup

For future official API features (when Amazon adds them), you can also set up OAuth:

1. Go to the [Login with Amazon Console](https://developer.amazon.com/loginwithamazon/console/site/lwa/overview.html)
2. Create a Security Profile
3. Under Web Settings, add:
   - **Allowed Origins**: `http://localhost:3000`
   - **Allowed Return URLs**: `http://localhost:3000/callback`
4. Run: `alexa-mcp-auth --client-id YOUR_ID --client-secret YOUR_SECRET`

## Security

- Your session cookies are stored **locally** on your machine in `~/.alexa-mcp/cookies.json`
- No data is sent to any third-party servers — only to Amazon's Alexa service
- The auth server runs locally on port 3000 and shuts down after capturing cookies
- You can clear your session at any time by deleting `~/.alexa-mcp/cookies.json`

## API Stability

This server uses Amazon's unofficial web API endpoints at `alexa.amazon.com` — the same endpoints used by the Alexa web app and community tools like Home Assistant. These endpoints are not officially documented and may change. Features are grouped by stability:

**Stable** (used by many community tools for years):
- Device discovery
- Lists (shopping, to-do)
- Reminders, timers, notifications

**Generally stable** (widely used but occasionally change):
- Smart home device control
- Media playback
- Volume control
- Announcements & TTS
- Routines

## License

MIT
