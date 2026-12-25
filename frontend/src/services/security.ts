import { panelFetch } from '../session'

const API_BASE_URL =
  `/api/security`;

// ---------------------------------------------------------
// Types
// ---------------------------------------------------------

export type SecurityStatus =
  | "active"
  | "inactive"
  | "warning"
  | "unknown";

export type FirewallAction = "allow" | "deny" | "limit";

export type FirewallProtocol = "tcp" | "udp";

export interface SecurityCheck {
  id: string;
  name: string;
  status: SecurityStatus;
  description: string;
  recommendation?: string | null;
}

export interface FirewallRule {
  number: number | null;
  to: string;
  action: string;
  from_address: string;
}

export interface FirewallInfo {
  installed: boolean;
  status: string;
  enabled: boolean;
  default_incoming?: string | null;
  default_outgoing?: string | null;
  rules: FirewallRule[];
  message?: string | null;
}

export interface FirewallRulePayload {
  port: number;
  action: FirewallAction;
  protocol: FirewallProtocol;
  source?: string | null;
}

export interface FirewallActionResponse {
  success: boolean;
  message: string;
}

export interface ProtectionServiceInfo {
  id: string;
  name: string;
  installed: boolean;
  status: string;
  enabled?: boolean | null;
  description: string;
  recommendation?: string | null;
}

export interface AutomaticUpdatesInfo {
  timer_active: boolean;
  installed: boolean;
  active: boolean;
  enabled?: boolean | null;
  description: string;
  recommendation?: string | null;
}

export interface SecuritySnapshot {
  checked_at: string;
  security_score: number;
  security_level: "good" | "moderate" | "low" | "unknown";
  checks: SecurityCheck[];
  firewall: FirewallInfo;
  protection_services: ProtectionServiceInfo[];
  automatic_updates: AutomaticUpdatesInfo;
}

// ---------------------------------------------------------
// API request helper
// ---------------------------------------------------------

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await panelFetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "Unable to connect to the Security API. Check that the backend is running.",
    );
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;

    try {
      const errorData = await response.json();

      if (typeof errorData.detail === "string") {
        message = errorData.detail;
      } else if (Array.isArray(errorData.detail)) {
        message = errorData.detail
          .map((item: { msg?: string }) => item.msg ?? "Invalid request")
          .join(", ");
      }
    } catch {
      // Keep the default HTTP error message.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

// ---------------------------------------------------------
// Security overview
// ---------------------------------------------------------

export async function getSecuritySnapshot(): Promise<SecuritySnapshot> {
  return apiRequest<SecuritySnapshot>("/snapshot");
}

// ---------------------------------------------------------
// Firewall information
// ---------------------------------------------------------

export async function getFirewallInfo(): Promise<FirewallInfo> {
  return apiRequest<FirewallInfo>("/firewall");
}

// ---------------------------------------------------------
// Firewall rule management
// ---------------------------------------------------------

export async function createFirewallRule(
  payload: FirewallRulePayload,
): Promise<FirewallActionResponse> {
  return apiRequest<FirewallActionResponse>("/firewall/rules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function editFirewallRule(
  expected: FirewallRule,
  payload: FirewallRulePayload,
): Promise<FirewallActionResponse> {
  return apiRequest<FirewallActionResponse>(
    `/firewall/rules/${expected.number}`,
    {
      method: "PUT",
      body: JSON.stringify({rule: payload, expected}),
    },
  );
}

export async function deleteFirewallRule(
  expected: FirewallRule,
): Promise<FirewallActionResponse> {
  return apiRequest<FirewallActionResponse>(
    `/firewall/rules/${expected.number}`,
    {
      method: "DELETE",
      body: JSON.stringify(expected),
    },
  );
}

// ---------------------------------------------------------
// Firewall controls
// ---------------------------------------------------------

export async function enableFirewall(): Promise<FirewallActionResponse> {
  return apiRequest<FirewallActionResponse>("/firewall/enable", {
    method: "POST",
  });
}

export async function disableFirewall(): Promise<FirewallActionResponse> {
  return apiRequest<FirewallActionResponse>("/firewall/disable", {
    method: "POST",
  });
}
