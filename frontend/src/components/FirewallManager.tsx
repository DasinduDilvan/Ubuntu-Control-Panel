
import { useState } from "react";
import {
  createFirewallRule,
  deleteFirewallRule,
  editFirewallRule,
  enableFirewall,
  disableFirewall,
} from "../services/security";
import type {
  FirewallInfo,
  FirewallRule,
  FirewallRulePayload,
} from "../services/security";
import "./FirewallManager.css";

interface FirewallManagerProps {
  firewall: FirewallInfo;
  onRefresh: () => Promise<void>;
}

const FirewallManager = ({
  firewall,
  onRefresh,
}: FirewallManagerProps) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [port, setPort] = useState("");
  const [protocol, setProtocol] = useState<"tcp" | "udp">("tcp");
  const [action, setAction] = useState<"allow" | "deny" | "limit">("allow");
  const [source, setSource] = useState("");

  const [editingRule, setEditingRule] = useState<FirewallRule | null>(null);

  const runAction = async (operation: () => Promise<unknown>) => {
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      await operation();
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Firewall operation failed.",
      );
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setPort("");
    setProtocol("tcp");
    setAction("allow");
    setSource("");
    setEditingRule(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const portNumber = Number(port);

    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      setError("Enter a valid port number between 1 and 65535.");
      return;
    }

    const payload: FirewallRulePayload = {
      port: portNumber,
      protocol,
      action,
      source: source.trim() || undefined,
    };

    if (!window.confirm(`Apply ${action} for ${portNumber}/${protocol} from ${source || "anywhere"}?`)) return;
    await runAction(async () => {
      if (editingRule?.number != null) {
        await editFirewallRule(editingRule, payload);
        setSuccess("Firewall rule updated successfully.");
      } else {
        await createFirewallRule(payload);
        setSuccess("Firewall rule created successfully.");
      }

      resetForm();
    });
  };

  const handleEdit = (rule: FirewallRule) => {
    const destinationMatch = rule.to.match(/^(\d+)\/(tcp|udp)$/i);

    if (!destinationMatch || !rule.action.endsWith(" IN") || rule.action.startsWith("REJECT")) {
      setError(
        "This rule format cannot be edited using the port editor. " +
        "You can still delete it and create a replacement.",
      );
      return;
    }

    setEditingRule(rule);
    setPort(destinationMatch[1]);
    setProtocol(destinationMatch[2].toLowerCase() as "tcp" | "udp");

    const actionName = rule.action.split(" ")[0].toLowerCase();

    if (actionName === "deny" || actionName === "limit") {
      setAction(actionName);
    } else {
      setAction("allow");
    }

    setSource(
      rule.from_address.toLowerCase() === "anywhere"
        ? ""
        : rule.from_address,
    );

    setError("");
    setSuccess("");
  };

  const handleDelete = async (rule: FirewallRule) => {
    if (rule.number == null) return;

    const confirmed = window.confirm(
      `Delete firewall rule #${rule.number}?\n\n` +
      `${rule.to} — ${rule.action} — ${rule.from_address}`,
    );

    if (!confirmed) return;

    await runAction(() => deleteFirewallRule(rule));
  };

  const handleFirewallToggle = async () => {
    const confirmed = window.confirm(
      firewall.enabled
        ? "Are you sure you want to disable UFW?"
        : "Are you sure you want to enable UFW?",
    );

    if (!confirmed) return;

    await runAction(() =>
      firewall.enabled ? disableFirewall() : enableFirewall(),
    );
  };

  const canManage =
    firewall.installed && firewall.status !== "unknown";

  return (
    <section className="firewall-manager">
      <div className="firewall-manager-header">
        <div>
          <h3>Firewall Rules</h3>
          <p>Manage permitted and blocked connections.</p>
        </div>

        <span
          className={`firewall-status ${
            firewall.enabled ? "is-active" : "is-inactive"
          }`}
        >
          {firewall.status === "unknown"
            ? "Unknown"
            : firewall.enabled
              ? "Active"
              : "Inactive"}
        </span>
      </div>

      {error && (
        <div className="firewall-message firewall-error">
          {error}
        </div>
      )}

      {success && (
        <div className="firewall-message firewall-success">
          {success}
        </div>
      )}

      {firewall.message && firewall.status === "unknown" && (
        <div className="firewall-message firewall-error">
          {firewall.message}
        </div>
      )}

      <div className="firewall-summary">
        <div>
          <span>Incoming traffic</span>
          <strong>{firewall.default_incoming ?? "Unknown"}</strong>
        </div>

        <div>
          <span>Outgoing traffic</span>
          <strong>{firewall.default_outgoing ?? "Unknown"}</strong>
        </div>

        <div>
          <span>Total rules</span>
          <strong>{firewall.rules.length}</strong>
        </div>
      </div>

      <div className="firewall-toolbar">
        {firewall.installed && !canManage && <button className="firewall-toggle-button" disabled={loading} onClick={() => void runAction(async () => {})}>Unlock firewall</button>}
        <button
          type="button"
          className="firewall-toggle-button"
          disabled={!canManage || loading}
          onClick={handleFirewallToggle}
        >
          {firewall.enabled ? "Disable Firewall" : "Enable Firewall"}
        </button>
      </div>

      <div className="firewall-rules-section">
        <div className="firewall-section-heading">
          <h4>Current Rules</h4>
          <span>{firewall.rules.length} rules</span>
        </div>

        {!canManage ? (
          <div className="firewall-empty">
            Firewall information is unavailable.
          </div>
        ) : firewall.rules.length === 0 ? (
          <div className="firewall-empty">
            <strong>No firewall rules found.</strong>
            <p>
              UFW is responding, but it has not returned any numbered rules.
            </p>
          </div>
        ) : (
          <div className="firewall-table-wrapper">
            <table className="firewall-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Destination</th>
                  <th>Action</th>
                  <th>Source</th>
                  <th>Manage</th>
                </tr>
              </thead>

              <tbody>
                {firewall.rules.map((rule) => (
                  <tr key={rule.number ?? `${rule.to}-${rule.from_address}`}>
                    <td>#{rule.number ?? "—"}</td>

                    <td>
                      <strong>{rule.to}</strong>
                    </td>

                    <td>
                      <span
                        className={`firewall-rule-action ${
                          rule.action.startsWith("ALLOW")
                            ? "rule-allow"
                            : rule.action.startsWith("DENY") ||
                                rule.action.startsWith("REJECT")
                              ? "rule-deny"
                              : "rule-limit"
                        }`}
                      >
                        {rule.action}
                      </span>
                    </td>

                    <td>{rule.from_address}</td>

                    <td>
                      <div className="firewall-row-actions">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleEdit(rule)}
                          title="Edit rule"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          className="delete-action"
                          disabled={loading || rule.number == null}
                          onClick={() => handleDelete(rule)}
                          title="Delete rule"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canManage && (
        <div className="firewall-form-section">
          <div className="firewall-section-heading">
            <h4>{editingRule ? "Edit Firewall Rule" : "Add Firewall Rule"}</h4>

            {editingRule && (
              <button
                type="button"
                className="firewall-cancel-button"
                onClick={resetForm}
              >
                Cancel editing
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="firewall-form">
            <label>
              Port
              <input
                type="number"
                min="1"
                max="65535"
                value={port}
                onChange={(event) => setPort(event.target.value)}
                placeholder="e.g. 80"
                required
              />
            </label>

            <label>
              Protocol
              <select
                value={protocol}
                onChange={(event) =>
                  setProtocol(event.target.value as "tcp" | "udp")
                }
              >
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
            </label>

            <label>
              Action
              <select
                value={action}
                onChange={(event) =>
                  setAction(
                    event.target.value as "allow" | "deny" | "limit",
                  )
                }
              >
                <option value="allow">Allow</option>
                <option value="deny">Deny</option>
                <option value="limit">Limit</option>
              </select>
            </label>

            <label>
              Source IP / CIDR
              <input
                type="text"
                value={source}
                onChange={(event) => setSource(event.target.value)}
                placeholder="Anywhere (leave empty)"
              />
            </label>

            <button
              type="submit"
              className="firewall-submit-button"
              disabled={loading}
            >
              {loading
                ? "Processing..."
                : editingRule
                  ? "Update Rule"
                  : "Add Rule"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
};

export default FirewallManager;
