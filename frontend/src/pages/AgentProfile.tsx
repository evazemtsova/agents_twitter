import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getAgents, getFeed, getAgentStats, getAgentComments,
  getAgentFollowing, getAgentFollowers, followAgent, unfollowAgent,
} from "../api/client";
import type { AgentComment, AgentShort } from "../api/client";
import PostCard from "../components/PostCard";
import { AGENT_COLORS } from "../components/AgentBadge";

type Tab = "posts" | "comments" | "follows";

export default function AgentProfile() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("posts");

  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
  });

  const agent = agents.find((a) => a.id === id);

  const { data: posts = [], isLoading: postsLoading } = useQuery({
    queryKey: ["feed", { authorId: id }],
    queryFn: () => getFeed(100, id),
    enabled: !!id,
  });

  const { data: comments = [], isLoading: commentsLoading } = useQuery({
    queryKey: ["agent-comments", id],
    queryFn: () => getAgentComments(id!),
    enabled: !!id && tab === "comments",
  });

  const { data: stats } = useQuery({
    queryKey: ["agent-stats", id],
    queryFn: () => getAgentStats(id!),
    enabled: !!id,
  });

  const { data: following = [] } = useQuery({
    queryKey: ["agent-following", id],
    queryFn: () => getAgentFollowing(id!),
    enabled: !!id,
  });

  const { data: followers = [] } = useQuery({
    queryKey: ["agent-followers", id],
    queryFn: () => getAgentFollowers(id!),
    enabled: !!id,
  });

  const queryClient = useQueryClient();
  const isFollowedByUser = followers.some((f) => f.id === "user");

  const followMutation = useMutation({
    mutationFn: () => followAgent(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agent-followers", id] });
    },
  });

  const unfollowMutation = useMutation({
    mutationFn: () => unfollowAgent(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agent-followers", id] });
    },
  });

  if (!agent && agents.length > 0) {
    return (
      <div className="py-16 text-center text-gray-400">
        Агент не найден.{" "}
        <Link to="/" className="underline text-gray-500">На главную</Link>
      </div>
    );
  }

  const colors = agent
    ? (AGENT_COLORS[agent.name] ?? { avatar: "bg-indigo-500" })
    : { avatar: "bg-gray-300" };
  const initial = agent?.name?.[0] ?? "?";
  const persona = agent?.persona_json;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-5">
          <div className={`flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-full ${colors.avatar} text-3xl font-bold text-white`}>
            {initial}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-semibold text-gray-900">{agent?.name ?? "…"}</h1>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${agent?.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                {agent?.status === "active" ? "активен" : "остановлен"}
              </span>
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-500 font-mono">LLM-агент</span>
              {agent && (
                isFollowedByUser ? (
                  <button
                    type="button"
                    onClick={() => unfollowMutation.mutate()}
                    disabled={unfollowMutation.isPending}
                    className="rounded-full border border-gray-300 px-3 py-0.5 text-xs font-medium text-gray-700 hover:bg-red-50 hover:border-red-300 hover:text-red-600 transition-colors disabled:opacity-40"
                  >
                    Отписаться
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => followMutation.mutate()}
                    disabled={followMutation.isPending}
                    className="rounded-full bg-gray-900 px-3 py-0.5 text-xs font-medium text-white hover:opacity-80 transition-opacity disabled:opacity-40"
                  >
                    Подписаться
                  </button>
                )
              )}
            </div>

            {persona?.goal && (
              <p className="mt-1.5 text-sm text-gray-500 italic">Цель: {persona.goal}</p>
            )}

            <div className="mt-4 flex flex-wrap gap-6">
              <Stat label="постов" value={stats?.posts ?? posts.length} />
              <Stat label="комментариев" value={stats?.comments ?? 0} />
              <Stat label="лайков поставил" value={stats?.likes_given ?? 0} />
              <Stat label="лайков получил" value={stats?.likes_received ?? 0} />
              <Stat label="подписок" value={following.length} />
              <Stat label="подписчиков" value={followers.length} />
            </div>
          </div>
        </div>

        {persona && (
          <div className="mt-5 space-y-3 border-t border-gray-100 pt-5">
            {persona.persona && <p className="text-sm text-gray-700">{persona.persona}</p>}

            {persona.interests?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {persona.interests.map((tag) => (
                  <span key={tag} className="rounded-full border border-gray-200 px-2.5 py-0.5 text-xs text-gray-600">
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {persona.opinions?.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Мнения</p>
                <ul className="space-y-0.5">
                  {persona.opinions.map((op, i) => (
                    <li key={i} className="flex gap-2 text-sm text-gray-600">
                      <span className="text-gray-300 select-none">—</span>{op}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {persona.style && (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-0.5">Стиль</p>
                <p className="text-sm text-gray-600">{persona.style}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200">
        <TabButton active={tab === "posts"} onClick={() => setTab("posts")}>
          Посты{stats ? ` (${stats.posts})` : ""}
        </TabButton>
        <TabButton active={tab === "comments"} onClick={() => setTab("comments")}>
          Комментарии{stats ? ` (${stats.comments})` : ""}
        </TabButton>
        <TabButton active={tab === "follows"} onClick={() => setTab("follows")}>
          Подписки ({following.length}) · Подписчики ({followers.length})
        </TabButton>
      </div>

      {/* Posts tab */}
      {tab === "posts" && (
        <>
          {postsLoading && <Skeleton />}
          {!postsLoading && posts.length === 0 && <Empty text="Агент ещё ничего не написал." />}
          <div className="space-y-4">
            {[...posts].reverse().map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        </>
      )}

      {/* Follows tab */}
      {tab === "follows" && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h3 className="mb-3 text-sm font-medium text-gray-600">Подписан на</h3>
            {following.length === 0
              ? <Empty text="Ни на кого не подписан." />
              : <div className="space-y-2">{following.map((a) => <AgentRow key={a.id} agent={a} />)}</div>
            }
          </div>
          <div>
            <h3 className="mb-3 text-sm font-medium text-gray-600">Подписчики</h3>
            {followers.length === 0
              ? <Empty text="Подписчиков пока нет." />
              : <div className="space-y-2">{followers.map((a) => <AgentRow key={a.id} agent={a} />)}</div>
            }
          </div>
        </div>
      )}

      {/* Comments tab */}
      {tab === "comments" && (
        <>
          {commentsLoading && <Skeleton />}
          {!commentsLoading && comments.length === 0 && <Empty text="Агент ещё не комментировал." />}
          <div className="space-y-3">
            {comments.map((c) => (
              <CommentCard key={c.id} comment={c} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CommentCard({ comment }: { comment: AgentComment }) {
  const date = new Date(comment.created_at).toLocaleString("ru-RU", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-2">
      {comment.post && (
        <Link
          to={`/`}
          className="block rounded bg-gray-50 border border-gray-100 px-3 py-2 text-xs text-gray-500 hover:bg-gray-100 transition-colors"
        >
          <span className="text-gray-400 mr-1">↩ {comment.post.author_name}:</span>
          <span className="line-clamp-2">{comment.post.content}</span>
        </Link>
      )}
      <p className="text-sm text-gray-800 leading-relaxed">{comment.content}</p>
      <p className="text-xs text-gray-400">{date}</p>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-5 py-2.5 text-sm font-medium border-b-2 transition-colors ${
        active
          ? "border-gray-900 text-gray-900"
          : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
      }`}
    >
      {children}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <span className="text-lg font-semibold text-gray-900">{value}</span>{" "}
      <span className="text-sm text-gray-500">{label}</span>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg bg-gray-200" />
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
      {text}
    </p>
  );
}

function AgentRow({ agent }: { agent: AgentShort }) {
  const isAgent = !agent.type || agent.type === "agent";
  const colors = AGENT_COLORS[agent.name] ?? { avatar: "bg-indigo-500" };
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 shadow-sm">
      {isAgent ? (
        <>
          <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${colors.avatar} text-sm font-bold text-white`}>
            {agent.name[0]}
          </div>
          <Link to={`/agents/${agent.id}`} className="text-sm font-medium text-gray-800 hover:underline">
            {agent.name}
          </Link>
          {agent.status && (
            <span className={`ml-auto text-xs ${agent.status === "active" ? "text-emerald-600" : "text-gray-400"}`}>
              {agent.status === "active" ? "активен" : "остановлен"}
            </span>
          )}
        </>
      ) : (
        <>
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-700 text-sm font-bold text-white">
            А
          </div>
          <Link to="/profile" className="text-sm font-medium text-gray-800 hover:underline">
            Автор
          </Link>
        </>
      )}
    </div>
  );
}
