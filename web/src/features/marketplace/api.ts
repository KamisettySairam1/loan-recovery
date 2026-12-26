import { apiRequest, fetchAllPages } from "../../shared/api";
import type { LifecycleRecord } from "../../shared/lifecycle";

export type PostType = string;

export type PostStatus = "open" | "paused" | "closed";
export type RiskLevel = "low" | "moderate" | "high" | "not_specified";

export type MarketplacePost = LifecycleRecord & {
  id: string;
  seq_id?: number;
  display_id?: string;
  reaction_count?: number;
  author_username: string;
  author_display_name: string;
  author_avatar_url: string;
  author_headline: string;
  is_author: boolean;
  post_type: PostType;
  title: string;
  summary: string;
  description: string;
  amount: string | null;
  currency: string;
  interest_rate: string | null;
  expected_return_rate: string | null;
  tenure_months: number | null;
  risk_level: RiskLevel;
  portfolio_highlights: string[];
  tags: string[];
  post_status: PostStatus;
  created_at: string;
  updated_at: string;
};

export type MarketplacePostInput = {
  post_type: PostType;
  title: string;
  summary: string;
  description: string;
  amount: string | null;
  interest_rate: string | null;
  expected_return_rate: string | null;
  tenure_months: number | null;
  risk_level: RiskLevel;
  portfolio_highlights: string[];
  tags: string[];
  post_status?: PostStatus;
};

export type PortfolioProfile = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  headline: string;
  bio: string;
  investment_strategy: string;
  experience_years: number;
  track_record_summary: string;
  specialties: string[];
  is_public: boolean;
  is_verified: boolean;
  updated_at: string;
};

export type DirectConversation = {
  id: string;
  post_id: string | null;
  post_title: string | null;
  partner_username: string;
  partner_display_name: string;
  partner_avatar_url: string;
  last_message: {
    preview: string;
    sender_username: string;
    created_at: string;
  } | null;
  unread_count: number;
  created_at: string;
  updated_at: string;
};

export type DirectMessage = {
  id: string;
  conversation: string;
  sender_username: string;
  sender_display_name: string;
  is_mine: boolean;
  body_text: string;
  created_at: string;
  read_at: string | null;
};

export function listPosts(
  params?: { post_type?: string; q?: string; mine?: boolean },
  signal?: AbortSignal,
): Promise<MarketplacePost[]> {
  const search = new URLSearchParams();
  if (params?.post_type) search.set("post_type", params.post_type);
  if (params?.q) search.set("q", params.q);
  if (params?.mine) search.set("mine", "true");
  const query = search.toString();
  return fetchAllPages<MarketplacePost>(
    `/marketplace/posts/${query ? `?${query}` : ""}`,
    signal,
  );
}

export function createPost(
  input: MarketplacePostInput,
  csrfToken: string,
): Promise<MarketplacePost> {
  return apiRequest<MarketplacePost>("/marketplace/posts/", {
    method: "POST",
    body: input,
    csrfToken,
  });
}

export function deletePost(id: string, csrfToken: string): Promise<void> {
  return apiRequest<void>(`/marketplace/posts/${id}/`, {
    method: "DELETE",
    csrfToken,
  });
}

export function reactToPost(
  id: string,
  csrfToken: string,
): Promise<{ id: string; display_id: string; reaction_count: number }> {
  return apiRequest(`/marketplace/posts/${id}/react/`, {
    method: "POST",
    csrfToken,
  });
}

export function getMyPortfolio(signal?: AbortSignal): Promise<PortfolioProfile> {
  return apiRequest<PortfolioProfile>("/marketplace/portfolio/", { signal });
}

export function updateMyPortfolio(
  input: Partial<Omit<PortfolioProfile, "id" | "username" | "display_name" | "avatar_url" | "is_verified" | "updated_at">>,
  csrfToken: string,
): Promise<PortfolioProfile> {
  return apiRequest<PortfolioProfile>("/marketplace/portfolio/", {
    method: "PATCH",
    body: input,
    csrfToken,
  });
}

export function getPublicPortfolio(
  username: string,
  signal?: AbortSignal,
): Promise<{ portfolio: PortfolioProfile; posts: MarketplacePost[] }> {
  return apiRequest(`/marketplace/portfolios/${encodeURIComponent(username)}/`, { signal });
}

export function listConversations(signal?: AbortSignal): Promise<DirectConversation[]> {
  return apiRequest<DirectConversation[]>("/marketplace/conversations/", { signal });
}

export function startConversation(
  payload: { recipient_username: string; post_id?: string | null },
  csrfToken: string,
): Promise<DirectConversation> {
  return apiRequest<DirectConversation>("/marketplace/conversations/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function listMessages(
  conversationId: string,
  signal?: AbortSignal,
): Promise<DirectMessage[]> {
  return apiRequest<DirectMessage[]>(
    `/marketplace/conversations/${conversationId}/messages/`,
    { signal },
  );
}

export function sendMessage(
  conversationId: string,
  body: string,
  csrfToken: string,
): Promise<DirectMessage> {
  return apiRequest<DirectMessage>(
    `/marketplace/conversations/${conversationId}/messages/`,
    {
      method: "POST",
      body: { body },
      csrfToken,
    },
  );
}
