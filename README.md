# Alexa MCP Server

An MCP (Model Context Protocol) server that lets Claude AI control your Amazon Alexa devices and services. Control smart home devices, make announcements, manage lists, set reminders, and more — all through natural language in Claude.

## Quick install (Claude Code)

Install it as a plugin:

```
/plugin install voice-home-control --marketplace kriskraw80/alexa-mcp-server
```

Then ask Claude "What Echo devices do I have?" and sign in to Amazon in the window that opens. The plugin works in Claude Code, the Code tab of the Claude desktop app, and Cowork running on your own computer. See the [plugin README](plugin/README.md) for what it runs, reads and sends.

To use the npm package instead, see [Setup](#setup). Install one or the other, not both.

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

- Node.js 22 or later
- Google Chrome or Microsoft Edge, for signing in
- An Amazon.com (United States) account with Alexa devices

## Setup

Add the server to Claude Code:

```bash
claude mcp add alexa -- npx -y alexa-mcp-server
```

Or add it to the Claude desktop app's `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "alexa": {
      "command": "npx",
      "args": ["-y", "alexa-mcp-server"]
    }
  }
}
```

Then ask Claude "What Alexa devices do I have?" A browser window opens on Amazon's own sign-in page. Sign in, the window closes by itself, and you can ask again. The same window opens again whenever Amazon ends the session.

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

## Security

- Sign-in happens on Amazon's own page. This software never sees your password.
- Your Amazon session cookies are saved only on your computer, in `~/.alexa-mcp/session.json`. They give access to your Amazon account, so protect them like a password. They are encrypted on Windows and macOS. On Linux the file is readable only by your user account.
- Requests go only to Amazon. See [PRIVACY.md](PRIVACY.md).
- Ask Claude to sign out of Alexa to delete the saved session.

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

This is an independent project. It is not made, endorsed or supported by Amazon.

## License

MIT
