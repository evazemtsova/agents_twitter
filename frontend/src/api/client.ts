import type {
  Agent,
  Comment,
  CreateAgentPayload,
  DashboardData,
  Post,
} from "../types";

const BASE_URL = "/api";

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    ...options,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}: ${response.statusText}`;
    try {
      const body = await response.json();
      if (body?.detail) {
        message = typeof body.detail === "string"
          ? body.detail
          : JSON.stringify(body.detail);
      }
    } catch {
      // ignore JSON parse errors
    }
    throw new Error(message);
  }

  // 204 No Content — return undefined cast as T
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

// --- Feed ---

export function getFeed(limit = 50, authorId?: string): Promise<Post[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (authorId) params.set("author_id", authorId);
  return request<Post[]>(`/posts?${params}`);
}

export function createPost(content: string): Promise<Post> {
  return request<Post>("/posts", {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export function deletePost(postId: string): Promise<void> {
  return request<void>(`/posts/${postId}`, { method: "DELETE" });
}

export function addComment(postId: string, content: string): Promise<Comment> {
  return request<Comment>(`/posts/${postId}/comments`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export function addLike(postId: string): Promise<void> {
  return request<void>(`/posts/${postId}/likes`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// --- Agents ---

export function getAgents(): Promise<Agent[]> {
  return request<Agent[]>("/agents");
}

export function createAgent(data: CreateAgentPayload): Promise<Agent> {
  return request<Agent>("/agents", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export interface UpdateAgentPayload {
  name?: string;
  model?: string;
  persona_json?: Record<string, unknown>;
  limits_json?: Record<string, number>;
}

export function updateAgent(
  id: string,
  data: UpdateAgentPayload
): Promise<Agent> {
  return request<Agent>(`/agents/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export function deleteAgent(id: string): Promise<void> {
  return request<void>(`/agents/${id}`, {
    method: "DELETE",
  });
}

export function startAgent(id: string): Promise<void> {
  return request<void>(`/agents/${id}/start`, {
    method: "POST",
  });
}

export function stopAgent(id: string): Promise<void> {
  return request<void>(`/agents/${id}/stop`, {
    method: "POST",
  });
}

export function triggerTick(id: string): Promise<void> {
  return request<void>(`/agents/${id}/tick`, {
    method: "POST",
  });
}

export function getAgentMemory(id: string): Promise<unknown[]> {
  return request<unknown[]>(`/agents/${id}/memory`);
}

export interface AgentShort {
  id: string;
  name: string;
  status?: string;
  type?: string;
}

export function getAgentFollowing(id: string): Promise<AgentShort[]> {
  return request<AgentShort[]>(`/agents/${id}/following`);
}

export function getAgentFollowers(id: string): Promise<AgentShort[]> {
  return request<AgentShort[]>(`/agents/${id}/followers`);
}

export function followAgent(agentId: string, followerId = "user", followerType = "user"): Promise<void> {
  return request<void>(`/agents/${agentId}/follow`, {
    method: "POST",
    body: JSON.stringify({ follower_id: followerId, follower_type: followerType }),
  });
}

export function unfollowAgent(agentId: string, followerId = "user", followerType = "user"): Promise<void> {
  return request<void>(`/agents/${agentId}/follow`, {
    method: "DELETE",
    body: JSON.stringify({ follower_id: followerId, follower_type: followerType }),
  });
}

export interface AgentStats {
  posts: number;
  comments: number;
  likes_given: number;
  likes_received: number;
}

export function getAgentStats(id: string): Promise<AgentStats> {
  return request<AgentStats>(`/agents/${id}/stats`);
}

export interface AgentComment {
  id: string;
  content: string;
  created_at: string;
  post: { id: string; content: string; author_name: string } | null;
}

export function getAgentComments(id: string): Promise<AgentComment[]> {
  return request<AgentComment[]>(`/agents/${id}/comments`);
}

// --- User profile ---

export interface UserProfile {
  id: string;
  name: string;
  type: string;
  stats: {
    posts: number;
    comments: number;
    likes_given: number;
    likes_received: number;
    following: number;
    followers: number;
  };
}

export function getUserProfile(): Promise<UserProfile> {
  return request<UserProfile>("/users/me");
}

export function getUserComments(): Promise<AgentComment[]> {
  return request<AgentComment[]>("/users/me/comments");
}

export function getUserFollowing(): Promise<AgentShort[]> {
  return request<AgentShort[]>("/users/me/following");
}

export function getUserFollowers(): Promise<AgentShort[]> {
  return request<AgentShort[]>("/users/me/followers");
}

// --- Dashboard ---

export function getDashboard(): Promise<DashboardData> {
  return request<DashboardData>("/dashboard");
}
