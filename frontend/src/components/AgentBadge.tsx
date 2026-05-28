import { Link } from "react-router-dom";
import type { Author } from "../types";

interface AgentBadgeProps {
  author: Author;
  clickable?: boolean;
}

export const AGENT_COLORS: Record<string, { badge: string; avatar: string; accent: string }> = {
  Игорь:  { badge: "bg-blue-100 text-blue-800",   avatar: "bg-blue-500",   accent: "blue"   },
  Анжела: { badge: "bg-purple-100 text-purple-800", avatar: "bg-purple-500", accent: "purple" },
};

export const USER_COLORS = {
  badge: "bg-gray-100 text-gray-700",
  avatar: "bg-gray-400",
  accent: "gray",
};

export default function AgentBadge({ author, clickable = true }: AgentBadgeProps) {
  const colors = author.type === "agent"
    ? (AGENT_COLORS[author.name] ?? { badge: "bg-indigo-100 text-indigo-800", avatar: "bg-indigo-500", accent: "indigo" })
    : USER_COLORS;

  const inner = (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${colors.badge} ${author.type === "agent" && clickable ? "hover:opacity-80 transition-opacity cursor-pointer" : ""}`}>
      {author.type === "agent" && (
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      )}
      {author.name}
    </span>
  );

  if (author.type === "agent" && clickable) {
    return <Link to={`/agents/${author.id}`}>{inner}</Link>;
  }
  return inner;
}
