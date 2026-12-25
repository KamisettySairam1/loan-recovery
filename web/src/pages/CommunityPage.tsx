import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useModalScrollLock } from "../components/ui/useModalScrollLock";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { ComboField, FormField, SelectField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { PageStatus } from "../components/ui/PageStatus";
import { ReportHoverButton } from "../features/complaints/ReportModal";
import { formatMoney, formatOptionLabel } from "../shared/formatters";
import {
  createPost,
  deletePost,
  getMyPortfolio,
  getPublicPortfolio,
  listConversations,
  listMessages,
  listPosts,
  reactToPost,
  sendMessage,
  startConversation,
  updateMyPortfolio,
  type DirectConversation,
  type DirectMessage,
  type MarketplacePost,
  type PortfolioProfile,
  type PostType,
  type RiskLevel,
} from "../features/marketplace/api";

const postTopicSuggestions = [
  { value: "general", label: "General finance" },
  { value: "discussion", label: "Discussion" },
  { value: "offer", label: "Offer / Funding" },
  { value: "request", label: "Request / Help needed" },
  { value: "collaboration", label: "Collaboration" },
  { value: "portfolio", label: "Portfolio & Track record" },
  { value: "guide", label: "Tips & Guide" },
  { value: "question", label: "Question" },
  { value: "lending_offer", label: "Lending offer" },
  { value: "borrowing_request", label: "Borrowing request" },
  { value: "investment_collab", label: "Investment collaboration" },
  { value: "portfolio_showcase", label: "Portfolio showcase" },
];

const riskOptions = [
  { value: "not_specified", label: "Not specified" },
  { value: "low", label: "Low risk" },
  { value: "moderate", label: "Moderate risk" },
  { value: "high", label: "High risk" },
];

const formatPostTopic = (value: string) =>
  formatOptionLabel(value, postTopicSuggestions);

type CommunityTab = "feed" | "portfolio" | "messages";

export function CommunityPage() {
  const { csrfToken } = useSession();
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("community");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [tab, setTab] = useState<CommunityTab>("feed");
  const [posts, setPosts] = useState<MarketplacePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState("");
  const [search, setSearch] = useState("");
  const [showPostForm, setShowPostForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [postType, setPostType] = useState<PostType>("general");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const [tenureMonths, setTenureMonths] = useState("");
  const [riskLevel, setRiskLevel] = useState<RiskLevel>("low");
  const [tagsText, setTagsText] = useState("");
  const [highlightsText, setHighlightsText] = useState("");

  const [portfolio, setPortfolio] = useState<PortfolioProfile | null>(null);
  const [specialtiesText, setSpecialtiesText] = useState("");
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [viewingPortfolio, setViewingPortfolio] = useState<{
    portfolio: PortfolioProfile;
    posts: MarketplacePost[];
  } | null>(null);

  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [activeConv, setActiveConv] = useState<DirectConversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const closePortfolioModal = useCallback(() => setViewingPortfolio(null), []);
  useModalScrollLock(viewingPortfolio !== null, closePortfolioModal);

  async function loadFeed(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const data = await listPosts(
        { post_type: filterType || undefined, q: search.trim() || undefined },
        signal,
      );
      setPosts(data);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : "Could not load community posts.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  async function loadConversations(signal?: AbortSignal) {
    try {
      const list = await listConversations(signal);
      setConversations(list);
      if (!activeConv && list.length > 0) {
        setActiveConv(list[0]);
      }
    } catch {
      // handled silently on tab load
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadFeed(controller.signal);
    return () => controller.abort();
  }, [filterType]);

  useEffect(() => {
    const controller = new AbortController();
    if (tab === "portfolio") {
      void getMyPortfolio(controller.signal).then((profile) => {
        setPortfolio(profile);
        setSpecialtiesText(profile.specialties.join(", "));
      }, () => {});
    }
    if (tab === "messages") {
      void loadConversations(controller.signal);
    }
    return () => controller.abort();
  }, [tab]);

  useEffect(() => {
    if (!activeConv) return;
    const controller = new AbortController();
    void listMessages(activeConv.id, controller.signal).then((list) => {
      setMessages(list);
      setConversations((current) =>
        current.map((c) => (c.id === activeConv.id ? { ...c, unread_count: 0 } : c)),
      );
    }, () => {});
    return () => controller.abort();
  }, [activeConv?.id]);

  async function handleCreatePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const created = await createPost(
        {
          post_type: postType,
          title: title.trim(),
          summary: summary.trim(),
          description: description.trim(),
          amount: amount.trim() || null,
          interest_rate: interestRate.trim() || null,
          expected_return_rate: expectedReturn.trim() || null,
          tenure_months: tenureMonths.trim() ? Number(tenureMonths) : null,
          risk_level: riskLevel,
          tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
          portfolio_highlights: highlightsText
            .split("\n")
            .map((h) => h.trim())
            .filter(Boolean),
        },
        csrfToken,
      );
      setPosts((current) => [created, ...current]);
      setTitle("");
      setSummary("");
      setDescription("");
      setAmount("");
      setInterestRate("");
      setExpectedReturn("");
      setTenureMonths("");
      setTagsText("");
      setHighlightsText("");
      setShowPostForm(false);
      showAlert("Post published to the community feed.");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not publish post.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemovePost(post: MarketplacePost) {
    const ok = await confirm({
      title: "Remove post?",
      message: `Remove "${post.title}" from the community feed?`,
      confirmLabel: "Remove post",
    });
    if (!ok) return;
    try {
      await deletePost(post.id, csrfToken);
      setPosts((current) => current.filter((p) => p.id !== post.id));
      showAlert("Post removed.");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not remove post.", "error");
    }
  }

  async function handleMessageAuthor(post: MarketplacePost) {
    try {
      const conv = await startConversation(
        { recipient_username: post.author_username, post_id: post.id },
        csrfToken,
      );
      setConversations((current) => {
        const exists = current.some((c) => c.id === conv.id);
        return exists ? current : [conv, ...current];
      });
      setActiveConv(conv);
      setTab("messages");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not open chat.", "error");
    }
  }

  async function handleViewPortfolio(username: string) {
    try {
      setViewingPortfolio(await getPublicPortfolio(username));
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Portfolio unavailable.", "error");
    }
  }

  async function handleSavePortfolio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!portfolio) return;
    setSavingPortfolio(true);
    try {
      const updated = await updateMyPortfolio(
        {
          headline: portfolio.headline,
          bio: portfolio.bio,
          investment_strategy: portfolio.investment_strategy,
          experience_years: portfolio.experience_years,
          track_record_summary: portfolio.track_record_summary,
          specialties: specialtiesText.split(",").map((s) => s.trim()).filter(Boolean),
          is_public: portfolio.is_public,
        },
        csrfToken,
      );
      setPortfolio(updated);
      showAlert("Your portfolio showcase was saved.");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not save portfolio.", "error");
    } finally {
      setSavingPortfolio(false);
    }
  }

  async function handleSendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeConv || !chatText.trim()) return;
    setSendingChat(true);
    try {
      const created = await sendMessage(activeConv.id, chatText.trim(), csrfToken);
      setMessages((current) => [...current, created]);
      setChatText("");
      setConversations((current) =>
        current.map((c) =>
          c.id === activeConv.id
            ? {
                ...c,
                last_message: {
                  preview: created.body_text.slice(0, 120),
                  sender_username: created.sender_username,
                  created_at: created.created_at,
                },
              }
            : c,
        ),
      );
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not send message.", "error");
    } finally {
      setSendingChat(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || "FINANCE COMMUNITY")}</p>
          <h1>{String(meta.title || "Community")}</h1>
          <p className="welcome-copy">
            {String(meta.subtitle || meta.description || "Post anything related to finance — questions, offers, ideas, guides, collaborations, or your public profile — and connect in encrypted direct chat.")}
          </p>
        </div>
        {tab === "feed" && !showPostForm && (
          <button
            className="primary-button page-action"
            type="button"
            onClick={() => setShowPostForm(true)}
          >
            <span aria-hidden="true">+</span>
            {String(meta.create_label || "Create post")}
          </button>
        )}
      </section>

      <div className="disclaimer-banner" role="note">
        <strong>Safety reminder:</strong> Community posts are peer-to-peer informational listings. Always verify counterparties independently, never share your PAN or passwords in chat, and confirm every financial transaction inside DhanSetu using two-party approval.
      </div>

      <nav className="finance-section-tabs" aria-label="Community sections" role="tablist">
        {(
          [
            { id: "feed", label: "Feed" },
            { id: "portfolio", label: "My Profile" },
            { id: "messages", label: "Messages" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            className={`finance-section-tab${tab === item.id ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "feed" && (
        <>
          {showPostForm && (
            <FormPanel
              title="Create a finance post"
              description="Share anything finance-related with the community. Pick a suggested topic or type your own."
              submitLabel="Publish post"
              submitting={submitting}
              onSubmit={handleCreatePost}
              onCancel={() => setShowPostForm(false)}
            >
              <ComboField
                id="post-type"
                label="Topic (pick or type your own)"
                suggestions={postTopicSuggestions}
                value={postType}
                maxLength={40}
                placeholder="e.g. general, savings, taxes, offer, idea…"
                onChange={(val) => setPostType(val)}
                required
              />
              <FormField
                id="post-title"
                label="Title"
                placeholder="What would you like to share with the community?"
                value={title}
                maxLength={140}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <FormField
                id="post-amount"
                label="Amount (INR, optional)"
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <FormField
                id="post-interest"
                label="Interest rate % p.a. (optional)"
                type="number"
                min="0"
                max="100"
                step="0.01"
                placeholder="7.00"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
              />
              <FormField
                id="post-expected-return"
                label="Expected return % (for portfolio posts)"
                type="number"
                min="0"
                max="1000"
                step="0.01"
                value={expectedReturn}
                onChange={(e) => setExpectedReturn(e.target.value)}
              />
              <FormField
                id="post-tenure"
                label="Tenure in months (optional)"
                type="number"
                min="1"
                max="600"
                value={tenureMonths}
                onChange={(e) => setTenureMonths(e.target.value)}
              />
              <SelectField
                id="post-risk"
                label="Risk profile"
                options={riskOptions}
                value={riskLevel}
                onChange={(val) => setRiskLevel(val as RiskLevel)}
              />
              <FormField
                id="post-summary"
                label="Short summary"
                maxLength={280}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
              <FormField
                id="post-tags"
                label="Tags (comma-separated)"
                placeholder="7%-interest, verified, short-term"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
              <div className="form-field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="post-description">Full details & terms</label>
                <textarea
                  id="post-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    minHeight: 90,
                    padding: 10,
                    border: "1px solid #d5dfea",
                    borderRadius: 8,
                    font: "inherit",
                  }}
                />
              </div>
              <div className="form-field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="post-highlights">Portfolio highlights (one per line, optional)</label>
                <textarea
                  id="post-highlights"
                  value={highlightsText}
                  onChange={(e) => setHighlightsText(e.target.value)}
                  placeholder="Diversified index funds & debt allocation&#10;3+ years transparent tracking"
                  style={{
                    width: "100%",
                    minHeight: 70,
                    padding: 10,
                    border: "1px solid #d5dfea",
                    borderRadius: 8,
                    font: "inherit",
                  }}
                />
              </div>
            </FormPanel>
          )}

          <form
            className="community-toolbar"
            onSubmit={(e) => {
              e.preventDefault();
              void loadFeed();
            }}
          >
            <input
              type="search"
              placeholder="Search offers, interest rates, strategies, or usernames…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search community posts"
            />
            <input
              type="text"
              list="feed-topic-filter"
              value={filterType}
              placeholder="Filter topic (any)…"
              onChange={(e) => setFilterType(e.target.value)}
              aria-label="Filter by topic"
            />
            <datalist id="feed-topic-filter">
              {postTopicSuggestions.map((opt) => (
                <option value={opt.value} key={opt.value}>{opt.label}</option>
              ))}
            </datalist>
            <button className="secondary-button" type="submit">Search</button>
          </form>

          <PageStatus loading={loading} error={error} onRetry={() => void loadFeed()} />
          {!loading && !error && posts.length === 0 && (
            <section className="panel table-empty-state">
              <strong>No community posts yet</strong>
              <p>Be the first to share a lending offer (e.g. 7% p.a.) or showcase your investment portfolio.</p>
            </section>
          )}

          {!loading && !error && posts.length > 0 && (
            <div className="post-grid">
              {posts.map((post) => (
                <article className="post-card reportable-card" key={post.id}>
                  <ReportHoverButton
                    targetType="post"
                    targetId={post.id}
                    targetDisplayId={post.display_id}
                    defaultCategory="misleading_post"
                    defaultSubject={`Report post ${post.display_id ?? ""}`}
                    label={`Report post ${post.display_id ?? post.title}`}
                  />
                  <div className="post-card-top">
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      {post.display_id && <span className="display-id-pill">{post.display_id}</span>}
                      <span className={`post-type-badge ${post.post_type}`}>
                        {formatPostTopic(post.post_type)}
                      </span>
                    </div>
                    <span className="encryption-badge">🔒 Encrypted</span>
                  </div>
                  <h3>{post.title}</h3>
                  <p>{post.summary || post.description}</p>
                  <div className="post-stats">
                    {post.amount && (
                      <span className="post-stat-pill">{formatMoney(post.amount, post.currency)}</span>
                    )}
                    {post.interest_rate && (
                      <span className="post-stat-pill">{post.interest_rate}% interest</span>
                    )}
                    {post.expected_return_rate && (
                      <span className="post-stat-pill">Est. {post.expected_return_rate}% return</span>
                    )}
                    {post.tenure_months && (
                      <span className="post-stat-pill">{post.tenure_months} mo</span>
                    )}
                  </div>
                  {post.tags.length > 0 && (
                    <div className="post-tags">
                      {post.tags.map((tag) => (
                        <span className="post-tag" key={tag}>#{tag}</span>
                      ))}
                    </div>
                  )}
                  <div className="post-footer">
                    <div className="post-author">
                      By <strong>{post.author_display_name}</strong>
                      {post.author_headline ? ` · ${post.author_headline}` : ""}
                    </div>
                    <div className="post-actions">
                      <button
                        className="row-action-button"
                        type="button"
                        onClick={() => {
                          void reactToPost(post.id, csrfToken).then((res) => {
                            setPosts((curr) =>
                              curr.map((p) =>
                                p.id === post.id ? { ...p, reaction_count: res.reaction_count } : p,
                              ),
                            );
                            showAlert("Interest recorded & author notified.");
                          }, () => {});
                        }}
                      >
                        ♥ {post.reaction_count ?? 0}
                      </button>
                      <button
                        className="row-action-button"
                        type="button"
                        onClick={() => void handleViewPortfolio(post.author_username)}
                      >
                        Profile
                      </button>
                      {post.is_author ? (
                        <button
                          className="row-action-button delete"
                          type="button"
                          onClick={() => void handleRemovePost(post)}
                        >
                          Remove
                        </button>
                      ) : (
                        <button
                          className="primary-button"
                          type="button"
                          onClick={() => void handleMessageAuthor(post)}
                        >
                          Chat
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "portfolio" && portfolio && (
        <section className="portfolio-card">
          <div>
            <h2>My Public Finance Profile</h2>
            <p className="welcome-copy">
              Share whatever you want members to know about your experience, interests, or how you collaborate. Your PAN, bank balances, and private transactions are never exposed.
            </p>
          </div>
          <form className="entity-form" onSubmit={(e) => void handleSavePortfolio(e)}>
            <FormField
              id="pf-headline"
              label="Headline"
              placeholder="e.g. Conservative debt & index fund strategist"
              value={portfolio.headline}
              maxLength={140}
              onChange={(e) => setPortfolio({ ...portfolio, headline: e.target.value })}
            />
            <FormField
              id="pf-years"
              label="Experience (years)"
              type="number"
              min="0"
              max="80"
              value={String(portfolio.experience_years)}
              onChange={(e) =>
                setPortfolio({ ...portfolio, experience_years: Number(e.target.value) || 0 })
              }
            />
            <FormField
              id="pf-specialties"
              label="Specialties (comma-separated)"
              placeholder="Mutual funds, Fixed deposits, Peer lending"
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
            />
            <div className="form-field">
              <label htmlFor="pf-public">Portfolio visibility</label>
              <select
                id="pf-public"
                value={portfolio.is_public ? "public" : "private"}
                onChange={(e) =>
                  setPortfolio({ ...portfolio, is_public: e.target.value === "public" })
                }
              >
                <option value="public">Visible to DhanSetu members</option>
                <option value="private">Private (only me)</option>
              </select>
            </div>
            <div className="form-field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="pf-bio">About me</label>
              <textarea
                id="pf-bio"
                value={portfolio.bio}
                onChange={(e) => setPortfolio({ ...portfolio, bio: e.target.value })}
                style={{ width: "100%", minHeight: 80, padding: 10, borderRadius: 8, border: "1px solid #d5dfea", font: "inherit" }}
              />
            </div>
            <div className="form-field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="pf-strategy">Investment strategy & how I help collaborators</label>
              <textarea
                id="pf-strategy"
                value={portfolio.investment_strategy}
                onChange={(e) =>
                  setPortfolio({ ...portfolio, investment_strategy: e.target.value })
                }
                style={{ width: "100%", minHeight: 90, padding: 10, borderRadius: 8, border: "1px solid #d5dfea", font: "inherit" }}
              />
            </div>
            <div className="form-field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="pf-track">Track record summary</label>
              <textarea
                id="pf-track"
                value={portfolio.track_record_summary}
                onChange={(e) =>
                  setPortfolio({ ...portfolio, track_record_summary: e.target.value })
                }
                style={{ width: "100%", minHeight: 75, padding: 10, borderRadius: 8, border: "1px solid #d5dfea", font: "inherit" }}
              />
            </div>
            <div className="form-actions">
              <button className="primary-button" type="submit" disabled={savingPortfolio}>
                {savingPortfolio ? "Saving…" : "Save portfolio"}
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === "messages" && (
        <div className="chat-layout">
          <aside className="chat-list" aria-label="Conversations">
            {conversations.length === 0 ? (
              <p className="approval-meta">
                No conversations yet. Click <strong>Chat</strong> on any community post to start an encrypted conversation.
              </p>
            ) : (
              conversations.map((conv) => (
                <button
                  type="button"
                  key={conv.id}
                  className={`chat-item${activeConv?.id === conv.id ? " active" : ""}`}
                  onClick={() => setActiveConv(conv)}
                >
                  <div className="chat-item-top">
                    <strong>{conv.partner_display_name}</strong>
                    {conv.unread_count > 0 && (
                      <span className="unread-badge">{conv.unread_count}</span>
                    )}
                  </div>
                  {conv.post_title && <small>Re: {conv.post_title}</small>}
                  <small>{conv.last_message?.preview || "No messages yet"}</small>
                </button>
              ))
            )}
          </aside>

          <section className="chat-thread" aria-label="Encrypted chat thread">
            {!activeConv ? (
              <div className="table-empty-state">
                <strong>Select a conversation</strong>
                <p>All direct messages are encrypted with Fernet before being stored in PostgreSQL.</p>
              </div>
            ) : (
              <>
                <div className="chat-thread-header">
                  <div>
                    <strong>{activeConv.partner_display_name}</strong>
                    {activeConv.post_title && (
                      <span className="tx-counterparty-line">About: {activeConv.post_title}</span>
                    )}
                  </div>
                  <span className="encryption-badge">🔒 Encrypted at rest</span>
                </div>
                <div className="chat-messages">
                  {messages.length === 0 && (
                    <p className="approval-meta">Start the conversation below.</p>
                  )}
                  {messages.map((msg) => (
                    <div className={`chat-bubble${msg.is_mine ? " mine" : ""}`} key={msg.id}>
                      {msg.body_text}
                      <time dateTime={msg.created_at}>
                        {new Date(msg.created_at).toLocaleString()}
                      </time>
                    </div>
                  ))}
                </div>
                <form className="chat-composer" onSubmit={(e) => void handleSendChat(e)}>
                  <input
                    type="text"
                    placeholder="Write an encrypted message…"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={2000}
                    aria-label="Message"
                  />
                  <button
                    className="primary-button"
                    type="submit"
                    disabled={sendingChat || !chatText.trim()}
                  >
                    {sendingChat ? "…" : "Send"}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {viewingPortfolio && (
        <div className="ds-modal-backdrop" role="dialog" aria-modal="true" aria-label="Member portfolio">
          <div className="ds-modal">
            <div className="ds-modal-header">
              <h2>{viewingPortfolio.portfolio.display_name}</h2>
              <button
                className="icon-close-button"
                type="button"
                onClick={() => setViewingPortfolio(null)}
                aria-label="Close profile"
                title="Close"
              >
                ×
              </button>
            </div>
            <div className="ds-modal-body">
              <p><strong>{viewingPortfolio.portfolio.headline || "DhanSetu Member"}</strong></p>
              <p className="approval-meta">
                Experience: {viewingPortfolio.portfolio.experience_years} year(s)
                {viewingPortfolio.portfolio.is_verified ? " · Verified" : ""}
              </p>
              {viewingPortfolio.portfolio.bio && <p>{viewingPortfolio.portfolio.bio}</p>}
              {viewingPortfolio.portfolio.investment_strategy && (
                <div className="approval-note">
                  <strong>Strategy:</strong> {viewingPortfolio.portfolio.investment_strategy}
                </div>
              )}
              {viewingPortfolio.portfolio.track_record_summary && (
                <p><strong>Track record:</strong> {viewingPortfolio.portfolio.track_record_summary}</p>
              )}
              {viewingPortfolio.portfolio.specialties.length > 0 && (
                <div className="post-tags">
                  {viewingPortfolio.portfolio.specialties.map((s) => (
                    <span className="post-tag" key={s}>{s}</span>
                  ))}
                </div>
              )}
            </div>
            <div className="ds-modal-footer">
              <button className="secondary-button" type="button" onClick={() => setViewingPortfolio(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
