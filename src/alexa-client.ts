import {
  AlexaConfig,
  AMAZON_TOKEN_URL,
  ALEXA_API_BASE,
  loadConfig,
  saveConfig,
} from "./config.js";

export class AlexaClient {
  private config: AlexaConfig;

  constructor() {
    const config = loadConfig();
    if (!config) {
      throw new Error(
        "Alexa MCP not configured. Run 'alexa-mcp-auth' first to authenticate."
      );
    }
    if (!config.refreshToken) {
      throw new Error(
        "No refresh token found. Run 'alexa-mcp-auth' to authenticate."
      );
    }
    this.config = config;
  }

  private async refreshAccessToken(): Promise<string> {
    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.config.refreshToken!,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });

    const response = await fetch(AMAZON_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Token refresh failed (${response.status}): ${text}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };

    this.config.accessToken = data.access_token;
    this.config.tokenExpiry = Date.now() + data.expires_in * 1000 - 60000;
    if (data.refresh_token) {
      this.config.refreshToken = data.refresh_token;
    }
    saveConfig(this.config);
    return data.access_token;
  }

  private async getAccessToken(): Promise<string> {
    if (
      this.config.accessToken &&
      this.config.tokenExpiry &&
      Date.now() < this.config.tokenExpiry
    ) {
      return this.config.accessToken;
    }
    return this.refreshAccessToken();
  }

  async request(
    path: string,
    options: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {}
  ): Promise<unknown> {
    const token = await this.getAccessToken();
    const url = `${ALEXA_API_BASE}${path}`;

    const response = await fetch(url, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Alexa API error (${response.status}): ${text}`);
    }

    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/json")) {
      return response.json();
    }
    return response.text();
  }

  // ── Device Discovery ──

  async getEndpoints(): Promise<unknown> {
    return this.request("/v1/endpoints");
  }

  // ── Device Control ──

  async setDevicePower(
    endpointId: string,
    state: "ON" | "OFF"
  ): Promise<unknown> {
    const directive =
      state === "ON" ? "TurnOn" : "TurnOff";
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.PowerController",
            name: directive,
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: {},
        },
      },
    });
  }

  async setBrightness(
    endpointId: string,
    brightness: number
  ): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.BrightnessController",
            name: "SetBrightness",
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: { brightness },
        },
      },
    });
  }

  async setColor(
    endpointId: string,
    hue: number,
    saturation: number,
    brightness: number
  ): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.ColorController",
            name: "SetColor",
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: {
            color: { hue, saturation, brightness },
          },
        },
      },
    });
  }

  async setThermostat(
    endpointId: string,
    temperature: number,
    scale: "CELSIUS" | "FAHRENHEIT" = "FAHRENHEIT"
  ): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.ThermostatController",
            name: "SetTargetTemperature",
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: {
            targetSetpoint: { value: temperature, scale },
          },
        },
      },
    });
  }

  async setVolume(endpointId: string, volume: number): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.Speaker",
            name: "SetVolume",
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: { volume },
        },
      },
    });
  }

  // ── Media Playback ──

  async playerControl(
    endpointId: string,
    action: "Play" | "Pause" | "Stop" | "Next" | "Previous"
  ): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/directives`, {
      method: "POST",
      body: {
        directive: {
          header: {
            namespace: "Alexa.PlaybackController",
            name: action,
            payloadVersion: "3",
          },
          endpoint: { endpointId },
          payload: {},
        },
      },
    });
  }

  // ── Notifications / Announcements ──

  async sendAnnouncement(
    text: string,
    endpointIds?: string[]
  ): Promise<unknown> {
    const targets = endpointIds
      ? endpointIds.map((id) => ({
          directive: {
            header: {
              namespace: "Alexa.Presentation.APLA",
              name: "RenderDocument",
            },
            endpoint: { endpointId: id },
          },
        }))
      : undefined;

    return this.request("/v1/notifications", {
      method: "POST",
      body: {
        notification: {
          variants: [
            {
              type: "Announce",
              content: {
                locale: "en-US",
                components: [{ type: "PlainText", text }],
              },
            },
          ],
          targets,
        },
      },
    });
  }

  async sendNotification(text: string): Promise<unknown> {
    return this.request("/v1/notifications", {
      method: "POST",
      body: {
        notification: {
          variants: [
            {
              type: "DeviceNotification",
              content: {
                locale: "en-US",
                components: [{ type: "PlainText", text }],
              },
            },
          ],
        },
      },
    });
  }

  // ── Lists (Shopping & To-Do) ──

  async getLists(): Promise<unknown> {
    return this.request("/v2/householdlists");
  }

  async getListItems(listId: string, status?: string): Promise<unknown> {
    const statusParam = status ? `?status=${status}` : "";
    return this.request(`/v2/householdlists/${listId}/items${statusParam}`);
  }

  async addListItem(listId: string, value: string): Promise<unknown> {
    return this.request(`/v2/householdlists/${listId}/items`, {
      method: "POST",
      body: { value, status: "active" },
    });
  }

  async updateListItem(
    listId: string,
    itemId: string,
    value: string,
    status: "active" | "completed"
  ): Promise<unknown> {
    return this.request(`/v2/householdlists/${listId}/items/${itemId}`, {
      method: "PUT",
      body: { value, status, version: 1 },
    });
  }

  async deleteListItem(listId: string, itemId: string): Promise<unknown> {
    return this.request(`/v2/householdlists/${listId}/items/${itemId}`, {
      method: "DELETE",
    });
  }

  // ── Reminders ──

  async getReminders(): Promise<unknown> {
    return this.request("/v1/alerts/reminders");
  }

  async createReminder(
    text: string,
    scheduledTime: string,
    timeZoneId: string = "America/New_York"
  ): Promise<unknown> {
    return this.request("/v1/alerts/reminders", {
      method: "POST",
      body: {
        requestTime: new Date().toISOString(),
        trigger: {
          type: "SCHEDULED_ABSOLUTE",
          scheduledTime,
          timeZoneId,
        },
        alertInfo: {
          spokenInfo: {
            content: [{ locale: "en-US", text }],
          },
        },
        pushNotification: { status: "ENABLED" },
      },
    });
  }

  async deleteReminder(alertToken: string): Promise<unknown> {
    return this.request(`/v1/alerts/reminders/${alertToken}`, {
      method: "DELETE",
    });
  }

  // ── Timers ──

  async getTimers(): Promise<unknown> {
    return this.request("/v1/alerts/timers");
  }

  async createTimer(
    durationInSeconds: number,
    label?: string
  ): Promise<unknown> {
    return this.request("/v1/alerts/timers", {
      method: "POST",
      body: {
        duration: `PT${durationInSeconds}S`,
        timerLabel: label || "Timer",
        createdTime: new Date().toISOString(),
        triggeringBehavior: {
          operation: { type: "ANNOUNCE" },
          notificationConfig: { playAudible: true },
        },
      },
    });
  }

  // ── Routines ──

  async getRoutines(): Promise<unknown> {
    return this.request("/v1/behaviors/automations");
  }

  async triggerRoutine(automationId: string): Promise<unknown> {
    return this.request(`/v1/behaviors/automations/${automationId}/execute`, {
      method: "POST",
    });
  }

  // ── Device State ──

  async getDeviceState(endpointId: string): Promise<unknown> {
    return this.request(`/v2/endpoints/${endpointId}/states`);
  }
}
