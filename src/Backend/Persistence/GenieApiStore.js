/**
 * Databricks Genie Conversation API (spaces / chat mode).
 * Auth via DATABRICKS_HOST + DATABRICKS_TOKEN (+ WORKSPACE_ID for unified hosts).
 */

const POLL_MS = 2500;
const MAX_WAIT_MS = 180_000;

function config() {
  const host = (process.env.DATABRICKS_HOST || "").replace(/\/$/, "");
  const token = process.env.DATABRICKS_TOKEN || "";
  const workspaceId = process.env.DATABRICKS_WORKSPACE_ID || "";
  const spaceId = process.env.DATABRICKS_GENIE_SPACE_ID || "";
  if (!host) {
    throw new Error("DATABRICKS_HOST missing (Apps or .env)");
  }
  if (!token) {
    throw new Error(
      "DATABRICKS_TOKEN missing. On Databricks Apps, add it as an app secret/env."
    );
  }
  if (!spaceId) {
    throw new Error(
      "DATABRICKS_GENIE_SPACE_ID missing. Set from terraform output genie_agent_id."
    );
  }
  return { host, token, workspaceId, spaceId };
}

function headers(cfg) {
  const h = {
    Authorization: `Bearer ${cfg.token}`,
    "Content-Type": "application/json"
  };
  if (cfg.workspaceId) h["X-Databricks-Org-Id"] = cfg.workspaceId;
  return h;
}

export function isGenieConfigured() {
  return Boolean(
    process.env.DATABRICKS_GENIE_SPACE_ID &&
      process.env.DATABRICKS_HOST &&
      process.env.DATABRICKS_TOKEN
  );
}

/**
 * Start a conversation or send a follow-up, then poll until COMPLETED.
 * @param {string} content
 * @param {string|null} conversationId
 * @returns {Promise<{ conversationId: string, message: object }>}
 */
export async function askConversation(content, conversationId = null) {
  const cfg = config();
  const started = conversationId
    ? await sendMessage(cfg, conversationId, content)
    : await startConversation(cfg, content);

  const message = await pollMessage(
    cfg,
    started.conversationId,
    started.messageId
  );
  return { conversationId: started.conversationId, message };
}

async function startConversation(cfg, content) {
  const res = await fetch(
    `${cfg.host}/api/2.0/genie/spaces/${cfg.spaceId}/start-conversation`,
    {
      method: "POST",
      headers: headers(cfg),
      body: JSON.stringify({ content })
    }
  );
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.message || body.error || JSON.stringify(body));
  }
  return {
    conversationId: body.conversation_id || body.conversation?.conversation_id,
    messageId: body.message_id || body.message?.message_id
  };
}

async function sendMessage(cfg, conversationId, content) {
  const res = await fetch(
    `${cfg.host}/api/2.0/genie/spaces/${cfg.spaceId}/conversations/${conversationId}/messages`,
    {
      method: "POST",
      headers: headers(cfg),
      body: JSON.stringify({ content })
    }
  );
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.message || body.error || JSON.stringify(body));
  }
  return {
    conversationId: body.conversation_id || conversationId,
    messageId: body.message_id || body.id || body.message?.message_id
  };
}

async function pollMessage(cfg, conversationId, messageId) {
  const deadline = Date.now() + MAX_WAIT_MS;
  let body;
  while (Date.now() < deadline) {
    const res = await fetch(
      `${cfg.host}/api/2.0/genie/spaces/${cfg.spaceId}/conversations/${conversationId}/messages/${messageId}`,
      { headers: headers(cfg) }
    );
    body = await res.json();
    if (!res.ok) {
      throw new Error(body.message || body.error || JSON.stringify(body));
    }
    const status = body.status;
    if (status === "COMPLETED" || status === "FAILED" || status === "CANCELLED") {
      if (status !== "COMPLETED") {
        const err =
          body.error ||
          body.status_description ||
          body.message ||
          `Genie message ${status}`;
        throw new Error(typeof err === "string" ? err : JSON.stringify(err));
      }
      return body;
    }
    await sleep(POLL_MS);
  }
  throw new Error("Genie timed out waiting for an answer.");
}

/**
 * Fetch SQL result for a query attachment on a completed message.
 * @returns {Promise<{ columns: string[], rows: any[][] }|null>}
 */
export async function getAttachmentQueryResult(
  conversationId,
  messageId,
  attachmentId
) {
  const cfg = config();
  const res = await fetch(
    `${cfg.host}/api/2.0/genie/spaces/${cfg.spaceId}/conversations/${conversationId}/messages/${messageId}/attachments/${attachmentId}/query-result`,
    { headers: headers(cfg) }
  );
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.message || body.error || JSON.stringify(body));
  }

  const statement = body.statement_response || body;
  const columns = (statement.manifest?.schema?.columns || []).map((c) => c.name);
  const rows = statement.result?.data_array || [];
  if (!columns.length) return null;
  return { columns, rows };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
