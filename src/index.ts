#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { AlexaWebClient, MEDIA_COMMANDS, SignInRequiredError } from "./alexa-web-client.js";
import { deleteSession, loadSession } from "./session-store.js";
import { closeSignInWindow, getSignInStatus, startSignIn } from "./sign-in.js";

const server = new McpServer(
  { name: "alexa-mcp-server", version: "1.1.0" },
  {
    instructions:
      "Devices, smart home devices, lists, reminders, timers, routines and playback change outside this chat. For each new " +
      "user request, call the matching list or get tool again instead of reusing results from earlier in the conversation, " +
      "and do not save those results to files or memory.",
  }
);

const READ = { readOnlyHint: true, openWorldHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };

const SIGN_IN_OPENED =
  "A browser window has opened on Amazon's own sign-in page. Ask the user to sign in there. The window closes by itself " +
  "when sign-in is finished, then try the request again. The Amazon password is never seen by this server. The resulting " +
  "Amazon session is saved only on this computer and sent only to Amazon.";

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
});

const failure = (message: string) => ({ ...text(message), isError: true });

async function openSignIn() {
  if (getSignInStatus().state === "waiting") {
    return text("The Amazon sign-in window is already open. Ask the user to finish signing in there, then try again.");
  }
  const finished = startSignIn();
  // Give an immediate problem, such as no browser being installed, a moment to surface.
  const problem = await Promise.race([
    finished.then(
      () => null,
      (error: Error) => error.message
    ),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
  ]);
  return problem ? failure(problem) : text(SIGN_IN_OPENED);
}

async function withAlexa(action: (client: AlexaWebClient) => Promise<unknown>) {
  try {
    const session = loadSession();
    if (!session) return await openSignIn();
    return text(await action(new AlexaWebClient(session)));
  } catch (error) {
    if (error instanceof SignInRequiredError) return openSignIn();
    return failure(error instanceof Error ? error.message : String(error));
  }
}

const serial = z.string().describe("The Echo's serial number, from list_devices");

server.registerTool(
  "sign_in",
  {
    title: "Sign in to Amazon",
    description:
      "Open Amazon's sign-in page in a browser window to connect the user's Alexa account. Use on first setup or to switch accounts.",
    annotations: WRITE,
  },
  openSignIn
);

server.registerTool(
  "sign_in_status",
  {
    title: "Check Amazon sign-in",
    description: "Check whether an Amazon account is connected and whether a sign-in window is still open.",
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => {
    const status = getSignInStatus();
    if (status.state === "waiting") return text("Waiting for the user to finish signing in.");
    if (status.state === "failed") return text(`Sign-in did not finish: ${status.reason}`);
    return text(loadSession() ? "An Amazon sign-in is saved on this computer." : "Not signed in.");
  }
);

server.registerTool(
  "sign_out",
  {
    title: "Sign out of Amazon",
    description: "Delete the Amazon session saved on this computer.",
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  async () => {
    deleteSession();
    return text("The saved Amazon session was deleted from this computer.");
  }
);

server.registerTool(
  "list_devices",
  {
    title: "List Echo devices",
    description: "List the user's Echo devices with the serial numbers other tools need.",
    annotations: READ,
  },
  () =>
    withAlexa(async (client) =>
      (await client.getDevices()).map((device) => ({
        name: device.accountName,
        serialNumber: device.serialNumber,
        deviceType: device.deviceType,
        deviceFamily: device.deviceFamily,
        online: device.online,
      }))
    )
);

server.registerTool(
  "get_device_state",
  {
    title: "Get playback state",
    description: "Get what an Echo device is currently playing.",
    inputSchema: { serial_number: serial, device_type: z.string().describe("The device type, from list_devices") },
    annotations: READ,
  },
  ({ serial_number, device_type }) => withAlexa((client) => client.getDeviceState(serial_number, device_type))
);

server.registerTool(
  "list_smart_home_devices",
  {
    title: "List smart home devices",
    description: "List smart home devices (lights, plugs, switches) with the entity IDs and actions they support.",
    annotations: READ,
  },
  () => withAlexa((client) => client.getSmartHomeDevices())
);

server.registerTool(
  "control_smart_home",
  {
    title: "Control a smart home device",
    description: "Turn a smart home device on or off, or set a light's brightness or color.",
    inputSchema: {
      entity_id: z.string().describe("The entity ID, from list_smart_home_devices"),
      action: z.enum(["turnOn", "turnOff", "setBrightness", "setColor", "setColorTemperature"]),
      brightness: z.number().int().min(0).max(100).optional().describe("Required for setBrightness"),
      color: z.string().optional().describe("Required for setColor and setColorTemperature, such as blue or warm_white"),
    },
    annotations: DESTRUCTIVE,
  },
  ({ entity_id, action, brightness, color }) =>
    withAlexa(async (client) => {
      const parameters: { action: string } & Record<string, unknown> = { action };
      const colorName = color?.trim().toLowerCase().replace(/\s+/g, "_");
      if (action === "setBrightness") {
        if (brightness === undefined) throw new Error("setBrightness needs a brightness from 0 to 100.");
        parameters["brightness"] = brightness;
      } else if (action === "setColor" || action === "setColorTemperature") {
        if (!colorName) throw new Error(`${action} needs a color name.`);
        parameters[action === "setColor" ? "colorName" : "colorTemperatureName"] = colorName;
      }
      await client.controlSmartHome(entity_id, parameters);
      return `Sent ${action}.`;
    })
);

server.registerTool(
  "set_volume",
  {
    title: "Set Echo volume",
    description: "Set the volume of an Echo device.",
    inputSchema: { serial_number: serial, volume: z.number().int().min(0).max(100) },
    annotations: WRITE,
  },
  ({ serial_number, volume }) =>
    withAlexa(async (client) => {
      await client.setVolume(serial_number, volume);
      return `Volume set to ${volume}.`;
    })
);

server.registerTool(
  "media_control",
  {
    title: "Control playback",
    description: "Control what is playing on an Echo device.",
    inputSchema: {
      serial_number: serial,
      command: z.enum(["stop", ...(Object.keys(MEDIA_COMMANDS) as Array<keyof typeof MEDIA_COMMANDS>)]),
    },
    annotations: WRITE,
  },
  ({ serial_number, command }) =>
    withAlexa(async (client) => {
      if (command === "stop") await client.stop(serial_number);
      else await client.mediaCommand(serial_number, command);
      return `Sent ${command}.`;
    })
);

server.registerTool(
  "announce",
  {
    title: "Make an announcement",
    description: "Announce text out loud, with a chime, on one Echo device or on every online Echo.",
    inputSchema: {
      text: z.string().min(1).describe("What to announce"),
      serial_number: serial.optional(),
      all_devices: z.boolean().default(false).describe("Announce on every online Echo"),
    },
    annotations: WRITE,
  },
  ({ text: message, serial_number, all_devices }) =>
    withAlexa(async (client) => {
      if (!all_devices && !serial_number) throw new Error("Give a serial_number, or set all_devices to true.");
      return `Announced on: ${(await client.announce(message, all_devices ? undefined : serial_number)).join(", ")}`;
    })
);

server.registerTool(
  "speak",
  {
    title: "Speak on an Echo",
    description: "Make one Echo device say text out loud.",
    inputSchema: { serial_number: serial, text: z.string().min(1).describe("What to say") },
    annotations: WRITE,
  },
  ({ serial_number, text: message }) =>
    withAlexa(async (client) => {
      await client.speak(serial_number, message);
      return "Sent.";
    })
);

server.registerTool(
  "get_lists",
  {
    title: "Get lists",
    description: "Get the user's Alexa shopping, to-do and custom lists.",
    annotations: READ,
  },
  () => withAlexa((client) => client.getLists())
);

server.registerTool(
  "get_list_items",
  {
    title: "Get list items",
    description: "Get every item on a list.",
    inputSchema: { list_id: z.string().describe("The list ID, from get_lists") },
    annotations: READ,
  },
  ({ list_id }) => withAlexa((client) => client.getListItems(list_id))
);

server.registerTool(
  "add_list_item",
  {
    title: "Add a list item",
    description: "Add an item to a list.",
    inputSchema: { list_id: z.string().describe("The list ID, from get_lists"), value: z.string().min(1) },
    annotations: WRITE,
  },
  ({ list_id, value }) =>
    withAlexa(async (client) => {
      await client.addListItem(list_id, value);
      return `Added "${value}".`;
    })
);

server.registerTool(
  "delete_list_item",
  {
    title: "Delete a list item",
    description: "Delete an item from a list.",
    inputSchema: {
      list_id: z.string().describe("The list ID, from get_lists"),
      item_id: z.string().describe("The item ID, from get_list_items"),
    },
    annotations: DESTRUCTIVE,
  },
  ({ list_id, item_id }) =>
    withAlexa(async (client) => {
      await client.deleteListItem(list_id, item_id);
      return "Item deleted.";
    })
);

server.registerTool(
  "get_reminders",
  { title: "Get reminders", description: "Get the user's Alexa reminders.", annotations: READ },
  () => withAlexa((client) => client.getNotifications("Reminder"))
);

server.registerTool(
  "create_reminder",
  {
    title: "Create a reminder",
    description: "Create a one-time reminder on an Echo device.",
    inputSchema: {
      serial_number: serial,
      label: z.string().min(1).describe("What to be reminded of"),
      date_time: z.string().describe("Local date and time, such as 2027-01-15T09:00:00"),
    },
    annotations: WRITE,
  },
  ({ serial_number, label, date_time }) =>
    withAlexa(async (client) => {
      await client.createReminder(serial_number, label, date_time);
      return `Reminder "${label}" set for ${date_time}.`;
    })
);

server.registerTool(
  "delete_reminder",
  {
    title: "Delete a reminder",
    description: "Delete a reminder.",
    inputSchema: { reminder_id: z.string().describe("The reminder ID, from get_reminders") },
    annotations: DESTRUCTIVE,
  },
  ({ reminder_id }) =>
    withAlexa(async (client) => {
      await client.deleteReminder(reminder_id);
      return "Reminder deleted.";
    })
);

server.registerTool(
  "get_timers",
  { title: "Get timers", description: "Get the timers on the user's Echo devices.", annotations: READ },
  () => withAlexa((client) => client.getNotifications("Timer"))
);

server.registerTool(
  "create_timer",
  {
    title: "Start a timer",
    description: "Start a timer on an Echo device. The Echo confirms it out loud.",
    inputSchema: {
      serial_number: serial,
      duration_seconds: z.number().int().min(1).max(86400),
      label: z.string().optional().describe("A name for the timer, such as pasta"),
    },
    annotations: WRITE,
  },
  ({ serial_number, duration_seconds, label }) =>
    withAlexa(async (client) => {
      await client.createTimer(serial_number, duration_seconds, label);
      return `Asked the Echo to start a ${duration_seconds}-second timer.`;
    })
);

server.registerTool(
  "get_routines",
  { title: "Get routines", description: "List the user's Alexa routines.", annotations: READ },
  () => withAlexa((client) => client.getRoutines())
);

server.registerTool(
  "trigger_routine",
  {
    title: "Run a routine",
    description: "Run an Alexa routine. A routine can do anything the user set it up to do, including controlling devices.",
    inputSchema: { automation_id: z.string().describe("The automation ID, from get_routines") },
    annotations: DESTRUCTIVE,
  },
  ({ automation_id }) =>
    withAlexa(async (client) => {
      await client.triggerRoutine(automation_id);
      return "Routine started.";
    })
);

process.stdin.once("close", async () => {
  await closeSignInWindow().catch(() => {});
  setTimeout(() => process.exit(0), 200);
});
await server.connect(new StdioServerTransport());
