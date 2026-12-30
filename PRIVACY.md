# Privacy Policy — Alexa MCP Server

## Overview

Alexa MCP Server is an open-source tool that connects Claude AI to your Amazon Alexa account. This policy explains what data is accessed and how it is handled.

## Data Collection

**We do not collect, store, or transmit any user data to third parties.**

All data flows directly between:
- Your local machine (where this MCP server runs)
- Amazon's official Alexa APIs

## Data Accessed

When you authorize this application, it may access:
- Your Alexa device list and device states
- Your Alexa shopping and to-do lists
- Your reminders and timers
- Your Alexa routines

This data is used only to fulfill your requests through Claude AI and is not stored beyond the current session.

## Credentials

Your Amazon OAuth credentials (Client ID, Client Secret, and refresh token) are stored locally on your machine at `~/.alexa-mcp/config.json`. They are never transmitted to any server other than Amazon's authentication endpoints.

## Revoking Access

You can revoke this application's access at any time:
1. Go to [Amazon Login & Security](https://www.amazon.com/ap/adam)
2. Find "Login with Amazon" or "Apps & Services"
3. Remove the application

You can also delete the local config file at `~/.alexa-mcp/config.json`.

## Contact

For questions or concerns, please open an issue on the [GitHub repository](https://github.com/kriskraw/alexa-mcp-server).
