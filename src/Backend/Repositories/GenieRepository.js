import {
  askConversation,
  getAttachmentQueryResult,
  isGenieConfigured
} from "@/Backend/Persistence/GenieApiStore";

export function genieIsConfigured() {
  return isGenieConfigured();
}

/**
 * Ask the Databricks Genie space and map to UI shape.
 * @param {string} question
 * @param {string|null} conversationId
 */
export async function askGenieSpace(question, conversationId = null) {
  const { conversationId: nextId, message } = await askConversation(
    question,
    conversationId
  );
  return mapMessageToAnswer(nextId, message);
}

async function mapMessageToAnswer(conversationId, message) {
  const attachments = message.attachments || [];
  const text = pickAnswerText(attachments);
  const queryAttachment = attachments.find((item) => item.query);
  let columns = null;
  let rows = null;

  if (queryAttachment?.attachment_id) {
    try {
      const result = await getAttachmentQueryResult(
        conversationId,
        message.message_id || message.id,
        queryAttachment.attachment_id
      );
      if (result) {
        columns = result.columns.map((name) => ({
          key: name,
          label: labelize(name),
          bar: /count|mismatch|total|on_brand|share/i.test(name)
        }));
        rows = result.rows.map((values) => {
          const row = {};
          result.columns.forEach((name, i) => {
            row[name] = values[i];
          });
          return withShare(row, columns);
        });
      }
    } catch {
      // Text-only answer is still useful if the query result expired.
    }
  }

  return {
    text: text || "Genie returned no text for this question.",
    columns,
    rows,
    note: "Answered from Databricks Genie over brand_monitor tables.",
    conversationId,
    source: "databricks"
  };
}

function pickAnswerText(attachments) {
  const texts = attachments.filter((item) => item.text?.content);
  const answer = texts.find(
    (item) =>
      item.text.purpose === "TEXT_ATTACHMENT_PURPOSE_ANSWER" ||
      item.text.purpose === "ANSWER"
  );
  if (answer) return answer.text.content;
  if (texts[0]) return texts[0].text.content;
  return "";
}

function labelize(name) {
  return String(name)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function withShare(row, columns) {
  const barCol = columns.find((column) => column.bar);
  if (!barCol) return row;
  const value = Number(row[barCol.key]);
  if (!Number.isFinite(value)) return row;
  return { ...row, share: Math.min(100, Math.max(0, value)) };
}
