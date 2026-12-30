# Privacy Policy

This policy covers the `alexa-mcp-server` npm package and the Voice Home Control plugin for Claude. Both run entirely on your own computer.

## What we collect

Nothing. The developer runs no server for this software and receives no data from it. There are no analytics and no tracking.

## What the software uses on your computer

- **Your Amazon session cookies.** You sign in on Amazon's own page in a temporary browser window. The software never sees your password. It saves the session cookies Amazon issues in `.alexa-mcp/session.json` in your home folder. They are encrypted with Windows data protection on Windows and with a key held in Keychain on macOS. On Linux the file is not encrypted, but only your user account can read it. These cookies give access to your Amazon account, so protect them like a password.
- **Your Alexa information**, such as devices, lists, reminders, timers, routines and what is playing. It is fetched when you ask for it and is not saved by this software.

## Where information goes

- **Amazon:** requests go to `www.amazon.com` and `alexa.amazon.com`. Amazon's privacy notice applies.
- **Claude:** results are returned to the Claude app you are using so it can answer you. Anthropic's privacy policy applies.

Nothing is sent to anyone else.

## Deleting your information

Ask Claude to sign out of Alexa, or delete the `.alexa-mcp` folder in your home folder. To end the session at Amazon as well, use "Sign out everywhere" in your Amazon account settings.

## Contact

Open an issue at [https://github.com/kriskraw80/alexa-mcp-server/issues](https://github.com/kriskraw80/alexa-mcp-server/issues).
