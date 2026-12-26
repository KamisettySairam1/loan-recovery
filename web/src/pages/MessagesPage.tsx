import { useEffect, useState, type FormEvent } from "react";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { apiRequest } from "../shared/api";

type Thread = {
  id: string;
  display_id: string;
  partner_username: string;
  partner_display_id: string;
  partner_display_name: string;
  context_label: string;
  last_message: { preview: string; sender_username: string; created_at: string } | null;
  unread_count: number;
};

type Message = {
  id: string;
  display_id: string;
  sender_username: string;
  sender_display_id: string;
  is_mine: boolean;
  text: string;
  created_at: string;
};

type BrokerStatus = {
  enabled: boolean;
  encryption: string;
  transport: string;
  redis_configured: boolean;
};

export function MessagesPage() {
  const { csrfToken } = useSession();
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("messages");
  const { showAlert } = useCustomAlert();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<BrokerStatus | null>(null);
  const [newRecipient, setNewRecipient] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  async function loadThreads(signal?: AbortSignal) {
    try {
      const list = await apiRequest<Thread[]>("/messaging/threads/", { signal });
      setThreads(list);
      if (!active && list.length > 0) setActive(list[0]);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadThreads(controller.signal);
    void apiRequest<BrokerStatus>("/messaging/status/", { signal: controller.signal }).then(setStatus, () => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const fetchMsgs = () => {
      void apiRequest<Message[]>(`/messaging/threads/${active.id}/messages/`, {
        signal: controller.signal,
      }).then((list) => {
        setMessages(list);
        setThreads((curr) =>
          curr.map((t) => (t.id === active.id ? { ...t, unread_count: 0 } : t)),
        );
      }, () => {});
    };
    fetchMsgs();
    const timer = window.setInterval(fetchMsgs, 8_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [active?.id]);

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newRecipient.trim()) return;
    try {
      const thread = await apiRequest<Thread>("/messaging/threads/", {
        method: "POST",
        body: { recipient_username: newRecipient.trim() },
        csrfToken,
      });
      setThreads((curr) => (curr.some((t) => t.id === thread.id) ? curr : [thread, ...curr]));
      setActive(thread);
      setNewRecipient("");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not start thread.", "error");
    }
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !draft.trim()) return;
    setSending(true);
    try {
      const msg = await apiRequest<Message>(`/messaging/threads/${active.id}/messages/`, {
        method: "POST",
        body: { body: draft.trim() },
        csrfToken,
      });
      setMessages((curr) => [...curr, msg]);
      setDraft("");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not send message.", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || "PRIVATE COMMUNICATION")}</p>
          <h1>{String(meta.title || "Messages")}</h1>
          <p className="welcome-copy">
            {String(meta.subtitle || meta.description || "Text-only 1:1 conversations stored in a dedicated encrypted table. Currently free for all members.")}
          </p>
        </div>
        <span className="encryption-badge">
          🔒 Encrypted · {status?.redis_configured ? "Redis real-time" : "PG live sync"}
        </span>
      </section>

      <form className="community-toolbar" data-ignore-unsaved="true" onSubmit={(e) => void handleStart(e)}>
        <input
          type="text"
          placeholder="Start chat with a member username…"
          value={newRecipient}
          onChange={(e) => setNewRecipient(e.target.value)}
        />
        <button className="primary-button" type="submit">Start chat</button>
      </form>

      <div className="chat-layout">
        <aside className="chat-list">
          {threads.length === 0 ? (
            <p className="approval-meta">No conversations yet. Enter a username above to begin.</p>
          ) : (
            threads.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`chat-item${active?.id === t.id ? " active" : ""}`}
                onClick={() => setActive(t)}
              >
                <div className="chat-item-top">
                  <strong>{t.partner_display_name}</strong>
                  {t.unread_count > 0 && <span className="unread-badge">{t.unread_count}</span>}
                </div>
                <small>{t.partner_display_id} · {t.display_id}</small>
                <small>{t.last_message?.preview || "No messages yet"}</small>
              </button>
            ))
          )}
        </aside>

        <section className="chat-thread">
          {!active ? (
            <div className="table-empty-state">
              <strong>Select a conversation</strong>
              <p>Encrypted text messages stay private to the two participants.</p>
            </div>
          ) : (
            <>
              <div className="chat-thread-header">
                <div>
                  <strong>{active.partner_display_name}</strong>{" "}
                  <span className="display-id-pill">{active.partner_display_id}</span>
                </div>
                <span className="display-id-pill">{active.display_id}</span>
              </div>
              <div className="chat-messages">
                {messages.map((m) => (
                  <div className={`chat-bubble${m.is_mine ? " mine" : ""}`} key={m.id}>
                    {m.text}
                    <time dateTime={m.created_at}>
                      {m.display_id} · {new Date(m.created_at).toLocaleString()}
                    </time>
                  </div>
                ))}
              </div>
              <form className="chat-composer" data-ignore-unsaved="true" onSubmit={(e) => void handleSend(e)}>
                <input
                  type="text"
                  placeholder="Write an encrypted message…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={2000}
                />
                <button className="primary-button" type="submit" disabled={sending || !draft.trim()}>
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  );
}
