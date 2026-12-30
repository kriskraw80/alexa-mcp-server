#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { AlexaWebClient } from "./alexa-web-client.js";

let webClient: AlexaWebClient;

function getClient(): AlexaWebClient {
  if (!webClient) {
    webClient = new AlexaWebClient();
  }
  return webClient;
}

function formatResult(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

function errorResponse(err: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: `Error: ${err instanceof Error ? err.message : String(err)}`,
      },
    ],
    isError: true,
  };
}

const server = new McpServer({
  name: "alexa-mcp-server",
  version: "1.0.0",
});

// ── Device Discovery & State ──

server.tool(
  "list_devices",
  "List all Alexa-connected Echo devices and smart home devices",
  {},
  async () => {
    try {
      const devices = await getClient().getDevices();
      const summary = devices.map((d: any) => ({
        name: d.accountName,
        serialNumber: d.serialNumber,
        deviceType: d.deviceType,
        deviceFamily: d.deviceFamily,
        online: d.online,
        capabilities: d.capabilities,
      }));
      return { content: [{ type: "text", text: formatResult(summary) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "list_smart_home_devices",
  "List all smart home devices (lights, plugs, thermostats, etc.)",
  {},
  async () => {
    try {
      const result = await getClient().getSmartHomeDevices();
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "get_device_state",
  "Get the current playback state of an Echo device",
  {
    serial_number: z.string().describe("The device serial number"),
    device_type: z.string().describe("The device type"),
  },
  async ({ serial_number, device_type }) => {
    try {
      const result = await getClient().getDeviceState(serial_number, device_type);
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Device Control ──

server.tool(
  "control_smart_home",
  "Control a smart home device (turn on/off, set brightness, etc.)",
  {
    entity_id: z.string().describe("The smart home device entity ID"),
    action: z.string().describe("Action: turnOn, turnOff, setBrightness, setColor, setColorTemperature, lock, unlock"),
    parameters: z.record(z.any()).optional().describe("Additional parameters (e.g. {brightness: 50})"),
  },
  async ({ entity_id, action, parameters }) => {
    try {
      const result = await getClient().controlSmartHome(entity_id, action, parameters);
      return {
        content: [{ type: "text", text: `Smart home command sent: ${action}\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "set_volume",
  "Set the volume on an Echo device (0-100)",
  {
    serial_number: z.string().describe("The device serial number"),
    device_type: z.string().describe("The device type"),
    volume: z.number().min(0).max(100).describe("Volume level (0-100)"),
  },
  async ({ serial_number, device_type, volume }) => {
    try {
      const result = await getClient().setVolume(serial_number, device_type, volume);
      return {
        content: [{ type: "text", text: `Volume set to ${volume}.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Media Playback ──

server.tool(
  "media_control",
  "Control media playback on an Echo device (play, pause, stop, next, previous)",
  {
    serial_number: z.string().describe("The device serial number"),
    device_type: z.string().describe("The device type"),
    command: z.enum(["PlayCommand", "PauseCommand", "StopCommand", "NextCommand", "PreviousCommand", "ShuffleCommand", "RepeatCommand"])
      .describe("Playback command"),
  },
  async ({ serial_number, device_type, command }) => {
    try {
      const result = await getClient().sendCommand(serial_number, device_type, command);
      return {
        content: [{ type: "text", text: `Media command sent: ${command}\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Announcements ──

server.tool(
  "announce",
  "Make an announcement on Echo devices (speaks text aloud)",
  {
    serial_number: z.string().describe("The Echo device serial number"),
    device_type: z.string().describe("The device type"),
    text: z.string().describe("The text to announce"),
    all_devices: z.boolean().default(false).describe("Announce on all devices"),
  },
  async ({ serial_number, device_type, text, all_devices }) => {
    try {
      const result = await getClient().announce(serial_number, device_type, text, all_devices);
      return {
        content: [{ type: "text", text: `Announcement sent: "${text}"\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "speak",
  "Make an Echo device speak text (text-to-speech)",
  {
    serial_number: z.string().describe("The Echo device serial number"),
    device_type: z.string().describe("The device type"),
    text: z.string().describe("The text to speak"),
  },
  async ({ serial_number, device_type, text }) => {
    try {
      const result = await getClient().speakOnDevice(serial_number, device_type, text);
      return {
        content: [{ type: "text", text: `Speaking: "${text}"\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Shopping & To-Do Lists ──

server.tool(
  "get_lists",
  "Get all Alexa lists (shopping list, to-do list, custom lists)",
  {},
  async () => {
    try {
      const result = await getClient().getLists();
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "get_list_items",
  "Get items from a specific list",
  {
    list_id: z.string().describe("The list ID"),
  },
  async ({ list_id }) => {
    try {
      const result = await getClient().getListItems(list_id);
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "add_list_item",
  "Add an item to a list (shopping list, to-do list, etc.)",
  {
    list_id: z.string().describe("The list ID"),
    value: z.string().describe("The item text to add"),
  },
  async ({ list_id, value }) => {
    try {
      const result = await getClient().addListItem(list_id, value);
      return {
        content: [{ type: "text", text: `Added "${value}" to list.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "delete_list_item",
  "Delete an item from a list",
  {
    list_id: z.string().describe("The list ID"),
    item_id: z.string().describe("The item ID to delete"),
  },
  async ({ list_id, item_id }) => {
    try {
      const result = await getClient().deleteListItem(list_id, item_id);
      return {
        content: [{ type: "text", text: `Item deleted.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Reminders ──

server.tool(
  "get_reminders",
  "Get all reminders and notifications",
  {},
  async () => {
    try {
      const result = await getClient().getNotifications();
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "create_reminder",
  "Create a new reminder on a specific Echo device",
  {
    serial_number: z.string().describe("The Echo device serial number"),
    device_type: z.string().describe("The device type"),
    label: z.string().describe("Reminder text"),
    date_time: z.string().describe("When to trigger (ISO 8601, e.g. 2024-12-25T09:00:00)"),
  },
  async ({ serial_number, device_type, label, date_time }) => {
    try {
      const result = await getClient().createReminder(serial_number, device_type, label, date_time);
      return {
        content: [{ type: "text", text: `Reminder created: "${label}" at ${date_time}\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "delete_reminder",
  "Delete a reminder or notification",
  {
    notification_id: z.string().describe("The notification/reminder ID"),
  },
  async ({ notification_id }) => {
    try {
      const result = await getClient().deleteNotification(notification_id);
      return {
        content: [{ type: "text", text: `Reminder deleted.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Timers ──

server.tool(
  "get_timers",
  "Get all active timers",
  {},
  async () => {
    try {
      const result = await getClient().getTimers();
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "create_timer",
  "Create a new timer on a specific Echo device",
  {
    serial_number: z.string().describe("The Echo device serial number"),
    device_type: z.string().describe("The device type"),
    duration_seconds: z.number().min(1).describe("Timer duration in seconds"),
    label: z.string().optional().describe("Timer label"),
  },
  async ({ serial_number, device_type, duration_seconds, label }) => {
    try {
      const result = await getClient().createTimer(serial_number, device_type, duration_seconds, label);
      const minutes = Math.floor(duration_seconds / 60);
      const seconds = duration_seconds % 60;
      const timeStr = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
      return {
        content: [{ type: "text", text: `Timer created for ${timeStr}${label ? ` (${label})` : ""}.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Routines ──

server.tool(
  "get_routines",
  "List all Alexa routines",
  {},
  async () => {
    try {
      const result = await getClient().getRoutines();
      return { content: [{ type: "text", text: formatResult(result) }] };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

server.tool(
  "trigger_routine",
  "Trigger/execute an Alexa routine by its automation ID",
  {
    automation_id: z.string().describe("The routine automation ID"),
  },
  async ({ automation_id }) => {
    try {
      const result = await getClient().triggerRoutine(automation_id);
      return {
        content: [{ type: "text", text: `Routine triggered.\n${formatResult(result)}` }],
      };
    } catch (err) {
      return errorResponse(err);
    }
  }
);

// ── Start Server ──

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Alexa MCP Server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
