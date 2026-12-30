import type { AmazonSession } from "./session-store.js";

const ALEXA = "https://alexa.amazon.com";
const LISTS = "https://www.amazon.com/alexashoppinglists/api/v2/lists";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SMART_HOME_QUERY =
  "query { endpoints { items { friendlyName displayCategories { primary { value } } legacyAppliance { entityId applianceTypes actions isEnabled } } } }";

export class SignInRequiredError extends Error {}

export interface EchoDevice {
  accountName: string;
  serialNumber: string;
  deviceType: string;
  deviceFamily: string;
  deviceOwnerCustomerId: string;
  online: boolean;
  capabilities: string[];
}

export const MEDIA_COMMANDS = {
  play: { type: "PlayCommand" },
  pause: { type: "PauseCommand" },
  next: { type: "NextCommand" },
  previous: { type: "PreviousCommand" },
  shuffle_on: { type: "ShuffleCommand", shuffle: true },
  shuffle_off: { type: "ShuffleCommand", shuffle: false },
  repeat_on: { type: "RepeatCommand", repeat: true },
  repeat_off: { type: "RepeatCommand", repeat: false },
} as const;

const pad = (value: number) => String(value).padStart(2, "0");
const id = encodeURIComponent;

export class AlexaWebClient {
  constructor(private readonly session: AmazonSession) {}

  private async request(url: string, method = "GET", body?: unknown): Promise<any> {
    const origin = new URL(url).origin;
    const response = await fetch(url, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
      headers: {
        Cookie: this.session.cookies,
        csrf: this.session.csrf,
        Accept: "application/json",
        "Content-Type": "application/json; charset=utf-8",
        Origin: origin,
        Referer: `${origin}/`,
        "User-Agent": USER_AGENT,
      },
    });
    const text = await response.text();

    if (response.status === 401 || response.status === 403 || (response.status >= 300 && response.status < 400)) {
      throw new SignInRequiredError("The Amazon sign-in has expired.");
    }
    if (!response.ok || response.status === 299) {
      throw new Error(`Amazon returned an error (${response.status}). ${text.slice(0, 300)}`);
    }
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Amazon returned an unexpected reply.");
    }
  }

  async getDevices(): Promise<EchoDevice[]> {
    return (await this.request(`${ALEXA}/api/devices-v2/device`)).devices;
  }

  private async findDevice(serialNumber: string): Promise<EchoDevice> {
    const device = (await this.getDevices()).find((candidate) => candidate.serialNumber === serialNumber);
    if (!device) throw new Error(`No Echo device has the serial number ${serialNumber}. Use list_devices to find it.`);
    return device;
  }

  getDeviceState(serialNumber: string, deviceType: string): Promise<any> {
    return this.request(`${ALEXA}/api/np/player?deviceSerialNumber=${id(serialNumber)}&deviceType=${id(deviceType)}`);
  }

  private runSequence(behaviorId: string, sequence: unknown): Promise<any> {
    return this.request(`${ALEXA}/api/behaviors/preview`, "POST", {
      behaviorId,
      sequenceJson: JSON.stringify(sequence),
      status: "ENABLED",
    });
  }

  private runOperation(type: string, skillId: string, operationPayload: object): Promise<any> {
    return this.runSequence("PREVIEW", {
      "@type": "com.amazon.alexa.behaviors.model.Sequence",
      startNode: {
        "@type": "com.amazon.alexa.behaviors.model.OpaquePayloadOperationNode",
        type,
        skillId,
        operationPayload,
      },
    });
  }

  private async deviceOperation(type: string, skillId: string, serialNumber: string, extra: object): Promise<any> {
    const device = await this.findDevice(serialNumber);
    return this.runOperation(type, skillId, {
      deviceType: device.deviceType,
      deviceSerialNumber: device.serialNumber,
      customerId: device.deviceOwnerCustomerId,
      locale: "en-US",
      ...extra,
    });
  }

  setVolume(serialNumber: string, volume: number): Promise<any> {
    return this.deviceOperation("Alexa.DeviceControls.Volume", "amzn1.ask.1p.alexadevicecontrols", serialNumber, {
      value: volume,
    });
  }

  stop(serialNumber: string): Promise<any> {
    return this.deviceOperation("Alexa.DeviceControls.Stop", "amzn1.ask.1p.alexadevicecontrols", serialNumber, {});
  }

  speak(serialNumber: string, text: string): Promise<any> {
    return this.deviceOperation("Alexa.Speak", "amzn1.ask.1p.saysomething", serialNumber, { textToSpeak: text });
  }

  async mediaCommand(serialNumber: string, command: keyof typeof MEDIA_COMMANDS): Promise<any> {
    const device = await this.findDevice(serialNumber);
    return this.request(
      `${ALEXA}/api/np/command?deviceSerialNumber=${id(device.serialNumber)}&deviceType=${id(device.deviceType)}`,
      "POST",
      { ...MEDIA_COMMANDS[command], contentFocusClientId: null }
    );
  }

  async announce(text: string, serialNumber?: string): Promise<string[]> {
    const targets = serialNumber
      ? [await this.findDevice(serialNumber)]
      : (await this.getDevices()).filter(
          (device) => device.online && ["ECHO", "KNIGHT", "ROOK"].includes(device.deviceFamily)
        );
    if (targets.length === 0) throw new Error("No Echo devices are online.");
    await this.runOperation("AlexaAnnouncement", "amzn1.ask.1p.routines.messaging", {
      expireAfter: "PT5S",
      content: [
        { locale: "en-US", display: { title: "Announcement", body: text }, speak: { type: "text", value: text } },
      ],
      target: {
        customerId: targets[0]!.deviceOwnerCustomerId,
        devices: targets.map((device) => ({
          deviceSerialNumber: device.serialNumber,
          deviceTypeId: device.deviceType,
        })),
      },
    });
    return targets.map((device) => device.accountName);
  }

  async getSmartHomeDevices(): Promise<any[]> {
    const result = await this.request(`${ALEXA}/nexus/v1/graphql`, "POST", { query: SMART_HOME_QUERY });
    if (!Array.isArray(result?.data?.endpoints?.items)) throw new Error("Amazon returned an unexpected reply.");
    return result.data.endpoints.items
      .filter((item: any) => item.legacyAppliance?.entityId)
      .map((item: any) => ({
        name: item.friendlyName,
        entityId: item.legacyAppliance.entityId,
        category: item.displayCategories?.primary?.value,
        actions: item.legacyAppliance.actions,
        enabled: item.legacyAppliance.isEnabled,
      }));
  }

  async controlSmartHome(entityId: string, parameters: { action: string } & Record<string, unknown>): Promise<any> {
    const result = await this.request(`${ALEXA}/api/phoenix/state`, "PUT", {
      controlRequests: [{ entityId, entityType: "APPLIANCE", parameters }],
    });
    if (result?.errors?.length) {
      throw new Error(`The device did not accept that: ${result.errors.map((error: any) => error.code).join(", ")}`);
    }
    return result;
  }

  async getLists(): Promise<any[]> {
    const result = await this.request(`${LISTS}/fetch`, "POST", {
      listAttributesToAggregate: [{ type: "totalActiveItemsCount" }],
      listOwnershipType: null,
    });
    return result.listInfoList.map((list: any) => ({
      listId: list.listId,
      name: list.listName ?? ({ SHOP: "Shopping list", TODO: "To-do list" }[list.listType as string] || list.listType),
      type: list.listType,
      activeItems: Number(list.aggregatedAttributes?.totalActiveItemsCount ?? 0),
    }));
  }

  async getListItems(listId: string): Promise<any[]> {
    const items: any[] = [];
    let nextToken: string | null = null;
    do {
      const page: string = nextToken ? `&nextToken=${id(nextToken)}` : "";
      const result = await this.request(`${LISTS}/${id(listId)}/items/fetch?limit=100${page}`, "POST", {
        itemAttributesToProject: ["quantity", "note"],
      });
      items.push(...(result.itemInfoList ?? []));
      nextToken = result.nextToken === nextToken ? null : (result.nextToken ?? null);
    } while (nextToken);
    return items.map((item) => ({
      itemId: item.itemId,
      value: item.itemName,
      completed: item.itemStatus === "COMPLETE",
      version: item.version,
    }));
  }

  async addListItem(listId: string, value: string): Promise<any> {
    const result = await this.request(`${LISTS}/${id(listId)}/items`, "POST", {
      items: [{ itemType: "KEYWORD", itemName: value }],
    });
    return result?.itemInfoList;
  }

  async deleteListItem(listId: string, itemId: string): Promise<void> {
    const item = (await this.getListItems(listId)).find((candidate) => candidate.itemId === itemId);
    if (!item) throw new Error("That item is not on the list.");
    await this.request(`${LISTS}/${id(listId)}/items/${id(itemId)}?version=${id(item.version)}`, "DELETE");
  }

  async getNotifications(type: "Reminder" | "Timer" | "Alarm"): Promise<any[]> {
    const result = await this.request(`${ALEXA}/api/notifications`);
    return result.notifications
      .filter((notification: any) => notification.type === type)
      .map((notification: any) => ({
        id: notification.id,
        label: notification.reminderLabel || notification.timerLabel || null,
        status: notification.status,
        date: notification.originalDate,
        time: notification.originalTime,
        remainingSeconds: type === "Timer" ? Math.round((notification.remainingTime ?? 0) / 1000) : undefined,
        deviceSerialNumber: notification.deviceSerialNumber,
      }));
  }

  async createReminder(serialNumber: string, label: string, dateTime: string): Promise<any> {
    const when = new Date(dateTime);
    if (Number.isNaN(when.getTime())) throw new Error("The reminder date and time could not be read.");
    if (when.getTime() <= Date.now()) throw new Error("The reminder time is in the past.");
    const device = await this.findDevice(serialNumber);
    return this.request(`${ALEXA}/api/notifications/createReminder`, "PUT", {
      type: "Reminder",
      status: "ON",
      alarmTime: when.getTime(),
      originalTime: `${pad(when.getHours())}:${pad(when.getMinutes())}:${pad(when.getSeconds())}.000`,
      originalDate: `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`,
      timeZoneId: null,
      reminderIndex: null,
      skillInfo: null,
      sound: null,
      deviceSerialNumber: device.serialNumber,
      deviceType: device.deviceType,
      recurringPattern: "",
      reminderLabel: label,
      isSaveInFlight: true,
      id: "createReminder",
      isRecurring: false,
      createdDate: Date.now(),
    });
  }

  async deleteReminder(notificationId: string): Promise<void> {
    const reminders = await this.getNotifications("Reminder");
    if (!reminders.some((reminder) => reminder.id === notificationId)) throw new Error("No reminder has that ID.");
    await this.request(`${ALEXA}/api/notifications/${id(notificationId)}`, "DELETE");
  }

  createTimer(serialNumber: string, seconds: number, label?: string): Promise<any> {
    const text = `set a ${seconds} second${label ? ` ${label}` : ""} timer`;
    return this.deviceOperation("Alexa.TextCommand", "amzn1.ask.1p.tellalexa", serialNumber, { text });
  }

  private getAutomations(): Promise<any[]> {
    return this.request(`${ALEXA}/api/behaviors/v2/automations?limit=2000`);
  }

  async getRoutines(): Promise<any[]> {
    return (await this.getAutomations()).map((routine) => ({
      automationId: routine.automationId,
      name: routine.name,
      phrases: (routine.triggers ?? []).flatMap((trigger: any) =>
        [trigger.payload?.utterance, ...(trigger.payload?.utterances ?? [])].filter(Boolean)
      ),
      status: routine.status,
    }));
  }

  async triggerRoutine(automationId: string): Promise<void> {
    const routine = (await this.getAutomations()).find((candidate) => candidate.automationId === automationId);
    if (!routine) throw new Error("No routine has that ID. Use get_routines to find it.");
    await this.runSequence(routine.sequence.sequenceId ? automationId : "PREVIEW", routine.sequence);
  }
}
