import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as http from "http";
import * as https from "https";

const CONFIG_DIR = path.join(os.homedir(), ".alexa-mcp");
const COOKIE_FILE = path.join(CONFIG_DIR, "cookies.json");
const ALEXA_BASE = "https://alexa.amazon.com";

export interface AlexaCookies {
  cookies: string;
  csrf?: string;
  savedAt?: number;
}

export function loadCookies(): AlexaCookies | null {
  try {
    if (!fs.existsSync(COOKIE_FILE)) return null;
    return JSON.parse(fs.readFileSync(COOKIE_FILE, "utf-8"));
  } catch {
    return null;
  }
}

export function saveCookies(data: AlexaCookies): void {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  data.savedAt = Date.now();
  fs.writeFileSync(COOKIE_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function makeRequest(
  urlStr: string,
  options: {
    method?: string;
    cookies: string;
    csrf?: string;
    body?: string;
    contentType?: string;
  }
): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const reqOptions: https.RequestOptions = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method: options.method || "GET",
      headers: {
        Cookie: options.cookies,
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Origin: ALEXA_BASE,
        Referer: ALEXA_BASE + "/",
      },
    };

    if (options.csrf) {
      (reqOptions.headers as Record<string, string>)["csrf"] = options.csrf;
    }

    if (options.body) {
      (reqOptions.headers as Record<string, string>)["Content-Type"] =
        options.contentType || "application/json";
      (reqOptions.headers as Record<string, string>)["Content-Length"] =
        Buffer.byteLength(options.body).toString();
    }

    const req = https.request(reqOptions, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () =>
        resolve({ status: res.statusCode || 0, body: data, headers: res.headers })
      );
    });
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

export class AlexaWebClient {
  private cookies: string;
  private csrf: string;

  constructor() {
    const saved = loadCookies();
    if (!saved) {
      throw new Error(
        "No Alexa cookies found. Run: alexa-mcp-auth --cookies"
      );
    }
    this.cookies = saved.cookies;
    this.csrf = saved.csrf || "";
  }

  private async request(
    path: string,
    method = "GET",
    body?: object
  ): Promise<any> {
    const url = `${ALEXA_BASE}${path}`;
    const resp = await makeRequest(url, {
      method,
      cookies: this.cookies,
      csrf: this.csrf,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (resp.status === 401 || resp.status === 403) {
      throw new Error(
        "Alexa session expired. Re-authenticate with: alexa-mcp-auth --cookies"
      );
    }

    if (resp.status >= 400) {
      throw new Error(`Alexa API error (${resp.status}): ${resp.body}`);
    }

    try {
      return JSON.parse(resp.body);
    } catch {
      return resp.body;
    }
  }

  async getDevices(): Promise<any> {
    const result = await this.request("/api/devices-v2/device");
    return result.devices || result;
  }

  async getDeviceState(serialNumber: string, deviceType: string): Promise<any> {
    return this.request(
      `/api/np/player?deviceSerialNumber=${serialNumber}&deviceType=${deviceType}`
    );
  }

  async sendCommand(
    serialNumber: string,
    deviceType: string,
    command: string
  ): Promise<any> {
    return this.request(
      `/api/np/command?deviceSerialNumber=${serialNumber}&deviceType=${deviceType}`,
      "POST",
      { type: command }
    );
  }

  async setVolume(
    serialNumber: string,
    deviceType: string,
    volume: number
  ): Promise<any> {
    return this.request(
      `/api/np/command?deviceSerialNumber=${serialNumber}&deviceType=${deviceType}`,
      "POST",
      { type: "VolumeLevelCommand", volumeLevel: volume }
    );
  }

  async executeSequenceCommand(
    serialNumber: string,
    deviceType: string,
    type: string,
    operationPayload: object
  ): Promise<any> {
    const sequence = {
      "@type": "com.amazon.alexa.behaviors.model.Sequence",
      startNode: {
        "@type":
          "com.amazon.alexa.behaviors.model.OpaquePayloadOperationNode",
        type,
        operationPayload: {
          deviceType,
          deviceSerialNumber: serialNumber,
          ...operationPayload,
        },
      },
    };

    return this.request("/api/behaviors/preview", "POST", {
      behaviorId: "PREVIEW",
      sequenceJson: JSON.stringify(sequence),
      status: "ENABLED",
    });
  }

  async announce(
    serialNumber: string,
    deviceType: string,
    text: string,
    allDevices = false
  ): Promise<any> {
    const operationPayload: any = {
      expireAfter: "PT5S",
      content: [{ locale: "en-US", display: { title: "Announcement", body: text }, speak: { type: "text", value: text } }],
      target: { customerId: await this.getCustomerId() },
    };

    if (allDevices) {
      operationPayload.target.targetDevices = undefined;
    } else {
      operationPayload.target.targetDevices = [
        { deviceSerialNumber: serialNumber, deviceTypeId: deviceType },
      ];
    }

    const sequence = {
      "@type": "com.amazon.alexa.behaviors.model.Sequence",
      startNode: {
        "@type": "com.amazon.alexa.behaviors.model.OpaquePayloadOperationNode",
        type: "AlexaAnnouncement",
        operationPayload,
      },
    };

    return this.request("/api/behaviors/preview", "POST", {
      behaviorId: "PREVIEW",
      sequenceJson: JSON.stringify(sequence),
      status: "ENABLED",
    });
  }

  async speakOnDevice(
    serialNumber: string,
    deviceType: string,
    text: string
  ): Promise<any> {
    return this.executeSequenceCommand(
      serialNumber,
      deviceType,
      "Alexa.Speak",
      { textToSpeak: text }
    );
  }

  async getCustomerId(): Promise<string> {
    const devices = await this.getDevices();
    if (devices && devices.length > 0) {
      return devices[0].deviceOwnerCustomerId;
    }
    throw new Error("No devices found to get customer ID");
  }

  async getRoutines(): Promise<any> {
    return this.request("/api/behaviors/v2/automations");
  }

  async triggerRoutine(automationId: string): Promise<any> {
    return this.request(
      `/api/behaviors/preview`,
      "POST",
      {
        behaviorId: automationId,
        sequenceJson: "{}",
        status: "ENABLED",
      }
    );
  }

  async getLists(): Promise<any> {
    return this.request("/api/namedLists");
  }

  async getListItems(listId: string): Promise<any> {
    return this.request(`/api/namedLists/${listId}/items`);
  }

  async addListItem(listId: string, value: string): Promise<any> {
    return this.request(`/api/namedLists/${listId}/item`, "POST", {
      value,
      listId,
    });
  }

  async deleteListItem(listId: string, itemId: string): Promise<any> {
    return this.request(
      `/api/namedLists/${listId}/item/${itemId}`,
      "DELETE"
    );
  }

  async getNotifications(): Promise<any> {
    return this.request("/api/notifications");
  }

  async createReminder(
    serialNumber: string,
    deviceType: string,
    label: string,
    dateTimeISO: string
  ): Promise<any> {
    const reminderTime = new Date(dateTimeISO);
    return this.request("/api/notifications/createReminder", "PUT", {
      type: "Reminder",
      status: "ON",
      alarmTime: reminderTime.getTime(),
      originalTime: `${reminderTime.getHours().toString().padStart(2, "0")}:${reminderTime.getMinutes().toString().padStart(2, "0")}:00.000`,
      originalDate: `${reminderTime.getFullYear()}-${(reminderTime.getMonth() + 1).toString().padStart(2, "0")}-${reminderTime.getDate().toString().padStart(2, "0")}`,
      deviceSerialNumber: serialNumber,
      deviceType,
      reminderLabel: label,
      isSaveInFlight: true,
    });
  }

  async deleteNotification(notificationId: string): Promise<any> {
    return this.request(`/api/notifications/${notificationId}`, "DELETE");
  }

  async getTimers(): Promise<any> {
    return this.request("/api/notifications?type=Timer");
  }

  async createTimer(
    serialNumber: string,
    deviceType: string,
    durationSeconds: number,
    label?: string
  ): Promise<any> {
    const hours = Math.floor(durationSeconds / 3600);
    const minutes = Math.floor((durationSeconds % 3600) / 60);
    const seconds = durationSeconds % 60;

    return this.request("/api/notifications/createTimer", "PUT", {
      type: "Timer",
      status: "ON",
      duration: `PT${hours}H${minutes}M${seconds}S`,
      deviceSerialNumber: serialNumber,
      deviceType,
      timerLabel: label || "",
      isSaveInFlight: true,
    });
  }

  async controlSmartHome(
    entityId: string,
    action: string,
    parameters?: Record<string, any>
  ): Promise<any> {
    const controlRequest: any = {
      controlRequests: [
        {
          entityId,
          entityType: "APPLIANCE",
          parameters: {
            action,
            ...parameters,
          },
        },
      ],
    };

    return this.request(
      "/api/phoenix/state",
      "PUT",
      controlRequest
    );
  }

  async getSmartHomeDevices(): Promise<any> {
    return this.request("/api/phoenix");
  }

  async getSmartHomeGroups(): Promise<any> {
    return this.request("/api/phoenix/group");
  }
}
