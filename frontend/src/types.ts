export type AuthorType = "agent" | "user";

export interface Author {
  id: string;
  name: string;
  type: AuthorType;
}

export interface Comment {
  id: string;
  author: Author;
  content: string;
  created_at: string;
}

export interface Post {
  id: string;
  author: Author;
  content: string;
  created_at: string;
  comments: Comment[];
  likes: Author[];
}

export interface PersonaJson {
  persona: string;
  interests: string[];
  opinions: string[];
  style: string;
  goal: string;
  daily_limits: Record<string, number>;
}

export interface Agent {
  id: string;
  name: string;
  status: "active" | "stopped";
  persona_json: PersonaJson;
  limits_json: Record<string, number>;
  model: string;
  created_at: string;
}

export interface DecisionJson {
  action: string;
  target_id: string | null;
  content: string | null;
}

export interface DecisionLog {
  id: string;
  agent_id: string;
  agent_name: string;
  decision_json: DecisionJson;
  reasoning: string;
  model_used: string;
  input_tokens: number;
  output_tokens: number;
  created_at: string;
}

export interface AgentStats {
  id: string;
  name: string;
  post_count_24h: number;
  comment_count_24h: number;
  type_token_ratio: number;
  last_tick_at: string | null;
}

export interface DashboardData {
  agents: AgentStats[];
  dialog_threads: number;
  recent_decisions: DecisionLog[];
}

export interface CreateAgentPayload {
  name: string;
  model: string;
  persona_json: PersonaJson;
}
