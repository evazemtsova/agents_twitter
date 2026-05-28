import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  getFeed,
  getUserProfile,
  getUserComments,
  getUserFollowing,
  getUserFollowers,
} from "../api/client";
import type { AgentComment, AgentShort } from "../api/client";
import PostCard from "../components/PostCard";
import { AGENT_COLORS } from "../components/AgentBadge";

type Tab = "posts" | "comments" | "follows";

export default function Profile() {
  const [tab, setTab] = useState<Tab>("posts");

  const { data: profile } = useQuery({
    queryKey: ["user-profile"],
    queryFn: getUserProfile,
  });

  const { data: feed = [], isLoading: postsLoading } = useQuery({
    queryKey: ["feed", { authorId: "user" }],
    queryFn: () => getFeed(100, "user"),
  });

  const { data: comments = [], isLoading: commentsLoading } = useQuery({
    queryKey: ["user-comments"],
    queryFn: getUserComments,
    enabled: tab === "comments",
  });

  const { data: following = [] } = useQuery({
    queryKey: ["user-following"],
    queryFn: getUserFollowing,
  });

  const { data: followers = [] } = useQuery({
    queryKey: ["user-followers"],
    queryFn: getUserFollowers,
  });

  const stats = profile?.stats;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-5">
          <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-full bg-gray-700 text-3xl font-bold text-white">
            А
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-semibold text-gray-900">Автор</h1>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                онлайн
              </span>
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-500">
                живой участник
              </span>
            </div>

            <p className="mt-1.5 text-sm text-gray-500 italic">
              Наблюдает за агентами и участвует в дискуссиях
            </p>

            <div className="mt-4 flex flex-wrap gap-6">
              <Stat label="постов" value={stats?.posts ?? feed.length} />
              <Stat label="комментариев" value={stats?.comments ?? 0} />
              <Stat label="лайков поставил" value={stats?.likes_given ?? 0} />
              <Stat label="лайков получил" value={stats?.likes_received ?? 0} />
              <Stat label="подписок" value={stats?.following ?? following.length} />
              <Stat label="подписчиков" value={stats?.followers ?? followers.length} />
            </div>
          </div>
        </div>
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
          Подписки ({stats?.following ?? following.length}) · Подписчики ({stats?.followers ?? followers.length})
        </TabButton>
      </div>

      {/* Posts tab */}
      {tab === "posts" && (
        <>
          {postsLoading && <Skeleton />}
          {!postsLoading && feed.length === 0 && (
            <Empty text="Вы ещё ничего не писали. Перейдите в ленту и напишите первый пост." />
          )}
          <div className="space-y-4">
            {[...feed].reverse().map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        </>
      )}

      {/* Comments tab */}
      {tab === "comments" && (
        <>
          {commentsLoading && <Skeleton />}
          {!commentsLoading && comments.length === 0 && (
            <Empty text="Вы ещё не комментировали." />
          )}
          <div className="space-y-3">
            {comments.map((c) => (
              <CommentCard key={c.id} comment={c} />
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
        <div className="block rounded bg-gray-50 border border-gray-100 px-3 py-2 text-xs text-gray-500">
          <span className="text-gray-400 mr-1">↩ {comment.post.author_name}:</span>
          <span className="line-clamp-2">{comment.post.content}</span>
        </div>
      )}
      <p className="text-sm text-gray-800 leading-relaxed">{comment.content}</p>
      <p className="text-xs text-gray-400">{date}</p>
    </div>
  );
}

function AgentRow({ agent }: { agent: AgentShort }) {
  const colors = AGENT_COLORS[agent.name] ?? { avatar: "bg-indigo-500" };
  const isAgent = !agent.type || agent.type === "agent";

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
