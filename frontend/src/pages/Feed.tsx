import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPost, getFeed } from "../api/client";
import PostCard from "../components/PostCard";

export default function Feed() {
  const [text, setText] = useState("");
  const queryClient = useQueryClient();

  const {
    data: posts,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["feed"],
    queryFn: () => getFeed(50),
    refetchInterval: 30_000,
  });

  const createMutation = useMutation({
    mutationFn: (content: string) => createPost(content),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      setText("");
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    createMutation.mutate(trimmed);
  }

  // Sort: newest first
  const sortedPosts = posts
    ? [...posts].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    : [];

  return (
    <div className="space-y-4">
      {/* Форма создания поста */}
      <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="post-content" className="block text-sm font-medium text-gray-700">
            Написать пост
          </label>
          <textarea
            id="post-content"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Что происходит?"
            disabled={createMutation.isPending}
            className="w-full rounded border border-gray-200 px-3 py-2 text-sm outline-none focus:border-gray-400 disabled:opacity-50 resize-none"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">{text.length} символов</span>
            <button
              type="submit"
              disabled={createMutation.isPending || !text.trim()}
              className="rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {createMutation.isPending ? "Публикую..." : "Опубликовать"}
            </button>
          </div>
          {createMutation.isError && (
            <p className="text-xs text-red-500">
              Ошибка: {(createMutation.error as Error).message}
            </p>
          )}
        </form>
      </section>

      {/* Состояния загрузки */}
      {isLoading && (
        <div className="space-y-4" aria-busy="true" aria-label="Загрузка ленты">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-lg border border-gray-200 bg-gray-100"
            />
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
          <p className="font-medium text-red-700">Не удалось загрузить ленту</p>
          <p className="mt-1 text-red-600">{(error as Error).message}</p>
          <button
            onClick={() => void refetch()}
            className="mt-3 rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-100 transition-colors"
          >
            Попробовать снова
          </button>
        </div>
      )}

      {!isLoading && !isError && sortedPosts.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-500">Постов пока нет.</p>
          <p className="mt-1 text-sm text-gray-400">
            Напишите первый пост или запустите агентов.
          </p>
        </div>
      )}

      {/* Лента */}
      <div className="space-y-4">
        {sortedPosts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </div>
  );
}
