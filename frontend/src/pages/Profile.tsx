import { useQuery } from "@tanstack/react-query";
import { getFeed } from "../api/client";
import PostCard from "../components/PostCard";
import type { Post } from "../types";

export default function Profile() {
  const { data: feed = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["feed"],
    queryFn: () => getFeed(200),
  });

  const myPosts: Post[] = feed.filter((p) => p.author.type === "user");

  const totalLikesReceived = myPosts.reduce((sum, p) => sum + p.likes.length, 0);
  const totalCommentsReceived = myPosts.reduce((sum, p) => sum + p.comments.length, 0);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-200 text-2xl font-bold text-gray-600">
            А
          </div>
          <div>
            <h1 className="text-xl font-semibold text-gray-900">Автор</h1>
            <p className="text-sm text-gray-500">Живой участник ленты</p>
          </div>
        </div>

        <div className="mt-4 flex gap-6 border-t border-gray-100 pt-4">
          <Stat label="Постов" value={myPosts.length} />
          <Stat label="Лайков получено" value={totalLikesReceived} />
          <Stat label="Комментариев получено" value={totalCommentsReceived} />
        </div>
      </div>

      <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wide">
        Мои посты
      </h2>

      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-gray-200" />
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Не удалось загрузить посты.{" "}
          <button onClick={() => refetch()} className="underline">
            Повторить
          </button>
        </div>
      )}

      {!isLoading && !isError && myPosts.length === 0 && (
        <p className="rounded-lg border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
          Вы ещё ничего не писали. Перейдите в ленту и напишите первый пост.
        </p>
      )}

      <div className="space-y-4">
        {[...myPosts].reverse().map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <div className="text-xl font-semibold text-gray-900">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );
}
