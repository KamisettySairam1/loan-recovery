import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { useSession } from "../../app/SessionContext";
import {
  askAssistant,
  getAssistantHistory,
  getAssistantInsights,
  type AssistantInsights,
  type AssistantMessageRecord,
} from "./api";

const quickPrompts = [
  "What is my net position?",
  "Monitor my investments",
  "How is my spending vs budgets?",
  "Interest on 100000 at 7 for 2 years",
  "Check pending approvals & reminders",
];

export function FloatingAiAssistant() {
  const { csrfToken } = useSession();
  const { getMeta } = useFeatureConfig();
  const aiMeta = getMeta("ai_assistant");
  const aiName = String(aiMeta.display_name || "DhanSetu AI");
  const aiFabLabel = String(aiMeta.fab_label || "AI Monitor");
  const aiSubtitle = String(aiMeta.subtitle || "Live financial engine + investment monitor");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "monitor">("chat");
  const [insights, setInsights] = useState<AssistantInsights | null>(null);
  const [history, setHistory] = useState<AssistantMessageRecord[]>([]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getAssistantInsights(controller.signal).then(setInsights, () => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void getAssistantInsights(controller.signal).then(setInsights, () => {});
    void getAssistantHistory(controller.signal).then(setHistory, () => {});
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history, open, tab]);

  async function submitQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setTab("chat");
    try {
      const answer = await askAssistant(trimmed, csrfToken);
      setHistory((current) => [...current, answer]);
      setQuestion("");
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Could not reach DhanSetu AI.",
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(question);
  }

  return (
    <>
      {open && (
        <aside className="ai-drawer" aria-label={`${aiName} Assistant`}>
          <div className="ai-drawer-header">
            <div>
              <h3>{aiName}</h3>
              <p>
                {insights?.llm_configured
                  ? "Connected LLM + live investment monitor"
                  : aiSubtitle}
              </p>
            </div>
            <button
              className="icon-close-button on-dark"
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
              title="Close"
            >
              ×
            </button>
          </div>

          <div className="ai-tabs" role="tablist">
            <button
              className={`ai-tab${tab === "chat" ? " active" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "chat"}
              onClick={() => setTab("chat")}
            >
              Ask AI
            </button>
            <button
              className={`ai-tab${tab === "monitor" ? " active" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "monitor"}
              onClick={() => setTab("monitor")}
            >
              Monitor ({insights?.alert_count ?? 0})
            </button>
          </div>

          {tab === "chat" ? (
            <>
              <div className="ai-body">
                {history.length === 0 && (
                  <div className="ai-msg assistant">
                    Hi! I monitor your investments, budgets, loans, approvals, and reminders in real time. Ask me anything!
                  </div>
                )}
                {history.map((item) => (
                  <div key={item.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div className="ai-msg user">{item.prompt}</div>
                    <div className="ai-msg assistant">
                      {item.reply}
                      <small>Engine: {item.engine}</small>
                    </div>
                  </div>
                ))}
                {error && <div className="inline-alert" role="alert">{error}</div>}
                <div className="ai-quick-prompts">
                  {quickPrompts.map((prompt) => (
                    <button
                      className="ai-quick-chip"
                      type="button"
                      key={prompt}
                      onClick={() => void submitQuestion(prompt)}
                      disabled={sending}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
                <div ref={endRef} />
              </div>

              <form className="ai-composer" onSubmit={handleSubmit}>
                <input
                  type="text"
                  placeholder="Ask about your money, loans, interest…"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  maxLength={1000}
                  aria-label="Ask DhanSetu AI"
                />
                <button className="primary-button" type="submit" disabled={sending || !question.trim()}>
                  {sending ? "…" : "Send"}
                </button>
              </form>
            </>
          ) : (
            <div className="ai-body">
              {insights && (
                <div className="ai-score-card">
                  <div>
                    <div style={{ fontSize: 10, opacity: 0.85, textTransform: "uppercase", letterSpacing: 1 }}>
                      Financial Health Score
                    </div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>
                      Savings rate: {insights.summary.savings_rate}% · Alerts: {insights.alert_count}
                    </div>
                  </div>
                  <div className="ai-score-value">{insights.health_score}</div>
                </div>
              )}

              {insights?.alerts.length === 0 ? (
                <div className="ai-msg assistant">
                  Everything looks healthy! No overdue reminders, budget overruns, or pending approvals right now.
                </div>
              ) : (
                insights?.alerts.map((alert) => (
                  <div className={`ai-alert-item ${alert.severity}`} key={alert.title}>
                    <strong>{alert.title}</strong>
                    <span>{alert.message}</span>
                    <Link
                      className="text-link"
                      to={alert.action_path}
                      onClick={() => setOpen(false)}
                    >
                      {alert.action_label} →
                    </Link>
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      )}

      <button
        className="ai-fab"
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label={`Open ${aiName} assistant`}
      >
        <span aria-hidden="true">✦</span>
        <span>{aiFabLabel}</span>
        {(insights?.alert_count ?? 0) > 0 && (
          <span className="ai-fab-badge">{insights?.alert_count}</span>
        )}
      </button>
    </>
  );
}
