# Voice Home Control

Control your Amazon Alexa devices from Claude: Echo speakers, smart home devices, lists, reminders, timers and routines.

This is an independent open-source project. It is not made, endorsed or supported by Amazon. "Amazon", "Alexa" and "Echo" are trademarks of Amazon.com, Inc. or its affiliates.

## What you need

- Claude Code, the Code tab of the Claude desktop app, or Cowork running on your own computer
- Node.js 22 or later
- Google Chrome or Microsoft Edge, for signing in
- An Amazon.com (United States) account with Alexa devices

## Getting started

1. Install the plugin. In Claude Code: `/plugin install voice-home-control --marketplace kriskraw80/alexa-mcp-server`
2. Ask Claude something like "What Echo devices do I have?"
3. A browser window opens on Amazon's own sign-in page. Sign in there. The window closes by itself.
4. Ask again.

Amazon ends sessions from time to time. When that happens the sign-in window opens again.

## Things to ask

- "Turn off the living room lights."
- "Announce on every Echo that dinner is ready."
- "Add milk to my shopping list."
- "Remind me on the kitchen Echo to call Mom tomorrow at 3 pm."
- "Run my goodnight routine."

## What it runs, reads and sends

- **It runs a local program.** Claude starts `server/index.mjs` with Node.js on your computer. It is an unminified bundle of the TypeScript source in this repository's `src` folder and the open-source packages it uses.
- **It opens a browser to sign you in.** The window uses a temporary, separate browser profile, not your everyday one. The plugin never sees your Amazon password. After sign-in it reads the Amazon session cookies from that temporary window, then closes the window and deletes the profile.
- **Those cookies give access to your Amazon account.** Treat them like a password. They are saved only on your computer, in `.alexa-mcp/session.json` in your home folder. They are encrypted with Windows data protection on Windows and with a key held in Keychain on macOS. On Linux the file is not encrypted, but only your user account can read it.
- **It sends requests only to Amazon**, at `www.amazon.com` and `alexa.amazon.com`. There is no other server, no analytics and no tracking. Results are returned to Claude so it can answer you.
- **It uses Amazon's unofficial web interface.** Amazon has no public interface for this, so features can stop working without notice.

## Sign out and uninstall

Ask Claude to "sign out of Alexa" to delete the saved session, then uninstall the plugin. To end the session at Amazon as well, use "Sign out everywhere" in your Amazon account settings.
