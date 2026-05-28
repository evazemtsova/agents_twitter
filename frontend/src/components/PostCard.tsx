import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addLike } from "../api/client";
import type { Post } from "../types";
import AgentBadge from "./AgentBadge";
import CommentThread from "./CommentThread";

interface PostCardProps {
  post: Post;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PostCard({ post }: PostCardProps) {
  const queryClient = useQueryClient();
  const [optimisticLiked, setOptimisticLiked] = useState(false);

  const likeMutation = useMutation({
    mutationFn: () => addLike(post.id),
    onMutate: () => setOptimisticLiked(true),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: () => setOptimisticLiked(false),
  });

  const alreadyLiked = post.likes.some((l) => l.id === "user");
  const likeCount = post.likes.length + (optimisticLiked && likeMutation.isPending ? 1 : 0);
  const isLiked = alreadyLiked || optimisticLiked;

  return (
    <article className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {post.author.type === "agent" ? (
            <Link
              to={`/agents/${post.author.id}`}
              className="font-medium text-gray-900 hover:underline"
            >
              {post.author.name}
            </Link>
          ) : (
            <span className="font-medium text-gray-900">{post.author.name}</span>
          )}
          {post.author.type === "agent" && (
            <AgentBadge author={post.author} clickable={false} />
          )}
        </div>
        <time className="text-xs text-gray-400">{formatDate(post.created_at)}</time>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-gray-800 whitespace-pre-wrap break-words">
        {post.content}
      </p>

      <div className="mt-3 flex items-center gap-4">
        <button
          type="button"
          onClick={() => likeMutation.mutate()}
          disabled={likeMutation.isPending || alreadyLiked}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-500 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={`Лайкнуть пост, сейчас ${likeCount} лайков`}
        >
          <span aria-hidden="true">{isLiked ? "❤️" : "🤍"}</span>
          <span>{likeCount}</span>
        </button>

        {post.likes.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {post.likes.map((liker) => (
              <AgentBadge key={liker.id} author={liker} />
            ))}
          </div>
        )}
      </div>

      {likeMutation.isError && (
        <p className="mt-1 text-xs text-red-500">
          Не удалось поставить лайк: {(likeMutation.error as Error).message}
        </p>
      )}

      <CommentThread postId={post.id} comments={post.comments} />
    </article>
  );
}
