import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { useSession } from "../../app/SessionContext";
import { useModalScrollLock } from "../../components/ui/useModalScrollLock";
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

function buildThoughtSteps(prompt: string): string[] {
  const q = prompt.toLowerCase();
  if (/interest|emi|loan|borrow|lent|tenure|amort/.test(q)) {
    return [
      "Parsing principal, rate, and loan terms",
      "Checking repayment & compounding formula",
      "Calculating totals and monthly impact",
      "Structuring clear financial breakdown",
    ];
  }
  if (/net\s*position|worth|asset|liabilit|balance/.test(q)) {
    return [
      "Reading tracked accounts, assets & investments",
      "Reconciling liabilities and active loans",
      "Computing net position snapshot",
    ];
  }
  if (/budget|spend|expense|saving|income|cash\s*flow/.test(q)) {
    return [
      "Reviewing monthly income & extra earnings",
      "Comparing recorded expenses against budgets",
      "Checking safe buffer & savings rate",
    ];
  }
  if (/invest|monitor|portfolio|alert|score|health/.test(q)) {
    return [
      "Scanning investment holdings & health score",
      "Checking budget warnings & overdue items",
      "Prioritizing actionable recommendations",
    ];
  }
  if (/approval|remind|pending|due|overdue/.test(q)) {
    return [
      "Checking pending two-party approvals",
      "Scanning upcoming & overdue reminders",
      "Summarizing items needing attention",
    ];
  }
  return [
    "Understanding your financial question",
    "Checking live account & ledger context",
    "Preparing a concise, verified answer",
  ];
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

type PendingExchange = {
  prompt: string;
  steps: string[];
  activeStep: number;
  phase: "thinking" | "typing";
  typedText: string;
  fullReply: string;
  engine: string;
};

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
  const [thoughtsById, setThoughtsById] = useState<Record<string | number, string[]>>({});
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string | number, boolean>>({});
  const [pending, setPending] = useState<PendingExchange | null>(null);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);

  const closeAi = useCallback(() => setOpen(false), []);
  useModalScrollLock(open, closeAi);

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
  }, [history, pending?.activeStep, pending?.phase, pending?.typedText, open, tab]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearInterval(typingTimerRef.current);
      }
    };
  }, []);

  function stopTypingTimer() {
    if (typingTimerRef.current !== null) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }

  function toggleThought(id: string | number) {
    setExpandedThoughts((curr) => ({ ...curr, [id]: !curr[id] }));
  }

  async function submitQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    stopTypingTimer();
    const myRunId = ++runIdRef.current;
    const steps = buildThoughtSteps(trimmed);

    setSending(true);
    setError(null);
    setQuestion("");
    setTab("chat");
    setPending({
      prompt: trimmed,
      steps,
      activeStep: 0,
      phase: "thinking",
      typedText: "",
      fullReply: "",
      engine: "",
    });

    // Fire API call in parallel while stepping through visible chain-of-thought stages
    const answerPromise = askAssistant(trimmed, csrfToken);

    let settled = false;
    let answerResult: AssistantMessageRecord | null = null;
    let answerError: unknown = null;
    answerPromise.then(
      (res) => {
        settled = true;
        answerResult = res;
      },
      (err) => {
        settled = true;
        answerError = err;
      },
    );

    // Advance chain-of-thought steps smoothly
    for (let i = 0; i < steps.length; i += 1) {
      if (runIdRef.current !== myRunId) return;
      setPending((curr) => (curr ? { ...curr, activeStep: i } : null));
      await wait(i === 0 ? 320 : 380);
    }

    // If API is still working, hold on the final reasoning step until it resolves
    if (!settled) {
      try {
        answerResult = await answerPromise;
      } catch (err) {
        answerError = err;
      }
    }

    if (runIdRef.current !== myRunId) return;

    if (answerError || !answerResult) {
      setPending(null);
      setSending(false);
      setError(
        answerError instanceof Error
          ? answerError.message
          : "Could not reach DhanSetu AI.",
      );
      return;
    }

    const finalAnswer = answerResult;
    // Mark all thought steps complete and start smooth word-chunk typing transition
    setPending({
      prompt: trimmed,
      steps,
      activeStep: steps.length,
      phase: "typing",
      typedText: "",
      fullReply: finalAnswer.reply,
      engine: finalAnswer.engine,
    });

    const fullText = finalAnswer.reply;
    // Split into tokens preserving whitespace/newlines so formatting stays intact
    const tokens = fullText.match(/\S+|\s+/g) ?? [fullText];
    const totalTokens = tokens.length;
    const chunkSize = totalTokens > 90 ? 4 : totalTokens > 45 ? 3 : 2;
    let cursor = 0;

    typingTimerRef.current = window.setInterval(() => {
      if (runIdRef.current !== myRunId) {
        stopTypingTimer();
        return;
      }
      cursor = Math.min(totalTokens, cursor + chunkSize);
      const nextSlice = tokens.slice(0, cursor).join("");

      if (cursor >= totalTokens) {
        stopTypingTimer();
        setThoughtsById((curr) => ({ ...curr, [finalAnswer.id]: steps }));
        setHistory((curr) => {
          if (curr.some((item) => item.id === finalAnswer.id)) return curr;
          return [...curr, finalAnswer];
        });
        setPending(null);
        setSending(false);
      } else {
        setPending((curr) => (curr ? { ...curr, typedText: nextSlice } : null));
      }
    }, 28);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(question);
  }

  return (
    <>
      {open &&
        createPortal(
          <>
            <div
              className="ai-drawer-backdrop"
              aria-hidden="true"
              onClick={closeAi}
            />
            <aside
              className="ai-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={`${aiName} Assistant`}
            >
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
                  onClick={closeAi}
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
                    {history.length === 0 && !pending && (
                      <div className="ai-msg assistant">
                        Hi! I monitor your investments, budgets, loans, approvals, and reminders in real time. Ask me anything!
                      </div>
                    )}
                    {history.map((item) => {
                      const savedSteps = thoughtsById[item.id];
                      const isExpanded = Boolean(expandedThoughts[item.id]);
                      return (
                        <div key={item.id} className="ai-exchange">
                          <div className="ai-msg user">{item.prompt}</div>
                          {savedSteps && savedSteps.length > 0 && (
                            <div className="ai-thought-saved">
                              <button
                                type="button"
                                className="ai-thought-toggle"
                                aria-expanded={isExpanded}
                                onClick={() => toggleThought(item.id)}
                              >
                                <span aria-hidden="true">{isExpanded ? "▾" : "▸"}</span>
                                <span>Thought process ({savedSteps.length} steps)</span>
                              </button>
                              {isExpanded && (
                                <ol className="ai-thought-list compact">
                                  {savedSteps.map((step) => (
                                    <li className="ai-thought-step is-done" key={step}>
                                      <span className="ai-thought-dot" aria-hidden="true">✓</span>
                                      <span>{step}</span>
                                    </li>
                                  ))}
                                </ol>
                              )}
                            </div>
                          )}
                          <div className="ai-msg assistant">
                            {item.reply}
                            <small>Engine: {item.engine}</small>
                          </div>
                        </div>
                      );
                    })}

                    {pending && (
                      <div className="ai-exchange">
                        <div className="ai-msg user">{pending.prompt}</div>
                        <div
                          className={`ai-thought-panel${pending.phase === "typing" ? " is-complete" : ""}`}
                          aria-live="polite"
                        >
                          <div className="ai-thought-header">
                            <span
                              className={`ai-thought-pulse${pending.phase === "typing" ? " is-done" : ""}`}
                              aria-hidden="true"
                            />
                            <strong>
                              {pending.phase === "thinking"
                                ? "Thinking through your question…"
                                : `Thought process completed (${pending.steps.length} steps)`}
                            </strong>
                          </div>
                          <ol className="ai-thought-list">
                            {pending.steps.map((step, index) => {
                              const state =
                                pending.phase === "typing" || index < pending.activeStep
                                  ? "is-done"
                                  : index === pending.activeStep
                                    ? "is-active"
                                    : "is-pending";
                              return (
                                <li className={`ai-thought-step ${state}`} key={step}>
                                  <span className="ai-thought-dot" aria-hidden="true">
                                    {state === "is-done" ? "✓" : state === "is-active" ? "•" : ""}
                                  </span>
                                  <span>{step}</span>
                                </li>
                              );
                            })}
                          </ol>
                        </div>

                        {pending.phase === "typing" ? (
                          <div className="ai-msg assistant is-typing" aria-live="polite">
                            {pending.typedText}
                            <span className="ai-typing-cursor" aria-hidden="true" />
                            <small>Engine: {pending.engine}</small>
                          </div>
                        ) : (
                          <div className="ai-msg assistant ai-typing-bubble" aria-label="Preparing response">
                            <span className="ai-typing-dots" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </span>
                            <span className="ai-typing-label">Drafting response…</span>
                          </div>
                        )}
                      </div>
                    )}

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

                  <form className="ai-composer" data-ignore-unsaved="true" onSubmit={handleSubmit}>
                    <input
                      type="text"
                      placeholder="Ask about your money, loans, interest…"
                      value={question}
                      onChange={(event) => setQuestion(event.target.value)}
                      maxLength={1000}
                      disabled={sending}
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
                          onClick={closeAi}
                        >
                          {alert.action_label} →
                        </Link>
                      </div>
                    ))
                  )}
                </div>
              )}
            </aside>
          </>,
          document.body,
        )}

      <button
        className={`ai-fab${open ? " is-open" : ""}${sending ? " is-thinking" : ""}`}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label={`Open ${aiName} — ${aiFabLabel}`}
        title={`${aiName} · Money & Investment Assistant`}
      >
        <span className="ai-orb-aura" aria-hidden="true" />
        <span className="ai-orb-ring" aria-hidden="true" />
        <span className="ai-orb-core" aria-hidden="true">
          <span className="ai-orb-blob ai-orb-blob-a" />
          <span className="ai-orb-blob ai-orb-blob-b" />
          <span className="ai-orb-blob ai-orb-blob-c" />
          <span className="ai-orb-sheen" />
          <svg
            className="ai-fab-icon"
            viewBox="0 0 44 44"
            width="36"
            height="36"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ds-ai-coin" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fff1bf" />
                <stop offset="50%" stopColor="#f8c24e" />
                <stop offset="100%" stopColor="#d9891f" />
              </linearGradient>
              <linearGradient id="ds-ai-spark" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#a7f3ff" />
              </linearGradient>
            </defs>
            {/* Gold money coin centered in Siri-style plasma orb */}
            <circle cx="22" cy="22" r="11.8" fill="url(#ds-ai-coin)" />
            <circle
              cx="22"
              cy="22"
              r="9.4"
              fill="none"
              stroke="#7a4c08"
              strokeOpacity="0.28"
              strokeWidth="1.1"
            />
            {/* Crisp Rupee symbol */}
            <path
              d="M17.8 16.9h8.4M17.8 20.1h8.4M23.1 16.9c1.8 0 2.8 1.1 2.8 2.9 0 2-1.5 3.3-4 3.4h-1.9l5.4 5.5"
              fill="none"
              stroke="#122b38"
              strokeWidth="2.15"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Twinkling AI sparkle stars */}
            <path
              className="ai-spark ai-spark-1"
              d="M35.5 4.8c.45 3.1 1.7 4.35 4.8 4.8-3.1.45-4.35 1.7-4.8 4.8-.45-3.1-1.7-4.35-4.8-4.8 3.1-.45 4.35-1.7 4.8-4.8z"
              fill="url(#ds-ai-spark)"
            />
            <path
              className="ai-spark ai-spark-2"
              d="M8.5 30.2c.28 1.85 1.0 2.57 2.85 2.85-1.85.28-2.57 1.0-2.85 2.85-.28-1.85-1.0-2.57-2.85-2.85 1.85-.28 2.57-1.0 2.85-2.85z"
              fill="#ffffff"
              fillOpacity="0.95"
            />
          </svg>
        </span>
        {(insights?.alert_count ?? 0) > 0 && (
          <span className="ai-fab-badge">{insights?.alert_count}</span>
        )}
      </button>
    </>
  );
}
