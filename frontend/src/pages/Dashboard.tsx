import { useQuery } from "@tanstack/react-query";
import { getDashboard } from "../api/client";
import type { AgentStats, DecisionLog } from "../types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ttr(value: number): string {
  return isNaN(value) ? "—" : value.toFixed(3);
}

interface AgentsTableProps {
  agents: AgentStats[];
}

function AgentsTable({ agents }: AgentsTableProps) {
  if (agents.length === 0) {
    return (
      <p className="text-sm text-gray-400 py-4 text-center">Нет данных по агентам.</p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <th className="pb-2 pr-4">Агент</th>
            <th className="pb-2 pr-4 text-right">Постов 24ч</th>
            <th className="pb-2 pr-4 text-right">Комментов 24ч</th>
            <th className="pb-2 pr-4 text-right">TTR</th>
            <th className="pb-2 text-right">Последний тик</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {agents.map((a) => (
            <tr key={a.id} className="py-2">
              <td className="py-2 pr-4 font-medium text-gray-900">{a.name}</td>
              <td className="py-2 pr-4 text-right tabular-nums text-gray-700">
                {a.post_count_24h}
              </td>
              <td className="py-2 pr-4 text-right tabular-nums text-gray-700">
                {a.comment_count_24h}
              </td>
              <td className="py-2 pr-4 text-right tabular-nums text-gray-700">
                {ttr(a.type_token_ratio)}
              </td>
              <td className="py-2 text-right text-gray-500">
                {a.last_tick_at ? formatDate(a.last_tick_at) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface DecisionsTableProps {
  decisions: DecisionLog[];
}

function DecisionsTable({ decisions }: DecisionsTableProps) {
  if (decisions.length === 0) {
    return (
      <p className="text-sm text-gray-400 py-4 text-center">
        Решений ещё нет.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <th className="pb-2 pr-3 whitespace-nowrap">Время</th>
            <th className="pb-2 pr-3">Агент</th>
            <th className="pb-2 pr-3">Действие</th>
            <th className="pb-2 pr-3">Рассуждение</th>
            <th className="pb-2 text-right whitespace-nowrap">Токены</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {decisions.slice(0, 20).map((d) => (
            <tr key={d.id} className="align-top">
              <td className="py-2 pr-3 text-xs text-gray-400 whitespace-nowrap">
                {formatDate(d.created_at)}
              </td>
              <td className="py-2 pr-3 font-medium text-gray-900 whitespace-nowrap">
                {d.agent_name}
              </td>
              <td className="py-2 pr-3">
                <span className="inline-block rounded bg-gray-100 px-1.5 py-0.5 text-xs font-mono text-gray-700">
                  {d.decision_json?.action ?? "—"}
                </span>
              </td>
              <td className="py-2 pr-3 text-xs text-gray-600 max-w-xs">
                <p className="line-clamp-2" title={d.reasoning}>
                  {d.reasoning || "—"}
                </p>
              </td>
              <td className="py-2 text-right text-xs tabular-nums text-gray-500 whitespace-nowrap">
                {d.input_tokens + d.output_tokens}
                <span className="text-gray-300"> ({d.input_tokens}+{d.output_tokens})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Dashboard() {
  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["dashboard"],
    queryFn: getDashboard,
    refetchInterval: 30_000,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Дашборд</h1>
        {dataUpdatedAt > 0 && (
          <span className="text-xs text-gray-400">
            Обновлено: {formatDate(new Date(dataUpdatedAt).toISOString())}
          </span>
        )}
      </div>

      {isLoading && (
        <div className="space-y-4" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-lg border border-gray-200 bg-gray-100"
            />
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
          <p className="font-medium text-red-700">Не удалось загрузить данные дашборда</p>
          <p className="mt-1 text-red-600">{(error as Error).message}</p>
          <button
            onClick={() => void refetch()}
            className="mt-3 rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-100"
          >
            Повторить
          </button>
        </div>
      )}

      {data && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">Агентов</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {data.agents.length}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">Диалоговых веток</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {data.dialog_threads}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">Решений в логе</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {data.recent_decisions.length}
              </p>
            </div>
          </div>

          {/* Agents table */}
          <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-gray-700">
              Активность агентов (24 ч)
            </h2>
            <AgentsTable agents={data.agents} />
          </section>

          {/* Decisions table */}
          <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-gray-700">
              Последние решения (до 20)
            </h2>
            <DecisionsTable decisions={data.recent_decisions} />
          </section>
        </>
      )}
    </div>
  );
}
