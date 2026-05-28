import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createAgent,
  deleteAgent,
  deletePost,
  getAgentMemory,
  getAgents,
  getFeed,
  startAgent,
  stopAgent,
  triggerTick,
  updateAgent,
} from "../api/client";
import type { UpdateAgentPayload } from "../api/client";
import type { Agent, CreateAgentPayload } from "../types";
import AgentBadge from "../components/AgentBadge";

// --- Agent Memory panel ---

interface MemoryPanelProps {
  agentId: string;
  onClose: () => void;
}

function MemoryPanel({ agentId, onClose }: MemoryPanelProps) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["agent-memory", agentId],
    queryFn: () => getAgentMemory(agentId),
  });

  return (
    <div className="mt-3 rounded border border-gray-200 bg-gray-50 p-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Память агента
        </h4>
        <button
          onClick={onClose}
          className="text-xs text-gray-400 hover:text-gray-700"
          type="button"
        >
          Скрыть
        </button>
      </div>

      {isLoading && (
        <p className="mt-2 text-xs text-gray-400">Загрузка...</p>
      )}
      {isError && (
        <p className="mt-2 text-xs text-red-500">
          Ошибка: {(error as Error).message}
        </p>
      )}
      {data && data.length === 0 && (
        <p className="mt-2 text-xs text-gray-400">Память пуста.</p>
      )}
      {data && data.length > 0 && (
        <pre className="mt-2 max-h-48 overflow-auto rounded bg-white p-2 text-xs text-gray-700 border border-gray-200">
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}

// --- Agent card ---

interface AgentCardProps {
  agent: Agent;
}

function AgentCard({ agent }: AgentCardProps) {
  const [showMemory, setShowMemory] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const queryClient = useQueryClient();

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
  }

  const startMutation = useMutation({
    mutationFn: () => startAgent(agent.id),
    onSuccess: invalidate,
  });

  const stopMutation = useMutation({
    mutationFn: () => stopAgent(agent.id),
    onSuccess: invalidate,
  });

  const tickMutation = useMutation({
    mutationFn: () => triggerTick(agent.id),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAgent(agent.id),
    onSuccess: invalidate,
  });

  const isActive = agent.status === "active";
  const isBusy =
    startMutation.isPending ||
    stopMutation.isPending ||
    tickMutation.isPending ||
    deleteMutation.isPending;

  const anyError =
    startMutation.error ??
    stopMutation.error ??
    tickMutation.error ??
    deleteMutation.error;

  return (
    <article className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-medium text-gray-900">{agent.name}</h3>
            <AgentBadge
              author={{ id: agent.id, name: agent.name, type: "agent" }}
            />
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                isActive
                  ? "bg-green-100 text-green-800"
                  : "bg-gray-100 text-gray-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isActive ? "bg-green-500" : "bg-gray-400"
                }`}
              />
              {isActive ? "Активен" : "Остановлен"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-gray-400">
            Модель: {agent.model} · Создан:{" "}
            {new Date(agent.created_at).toLocaleDateString("ru-RU")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isActive ? (
            <button
              onClick={() => stopMutation.mutate()}
              disabled={isBusy}
              className="rounded border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              type="button"
            >
              {stopMutation.isPending ? "..." : "Стоп"}
            </button>
          ) : (
            <button
              onClick={() => startMutation.mutate()}
              disabled={isBusy}
              className="rounded bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 disabled:opacity-50"
              type="button"
            >
              {startMutation.isPending ? "..." : "Запустить"}
            </button>
          )}

          <button
            onClick={() => tickMutation.mutate()}
            disabled={isBusy}
            className="rounded border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            type="button"
          >
            {tickMutation.isPending ? "..." : "Тик сейчас"}
          </button>

          <button
            onClick={() => setShowMemory((v) => !v)}
            className="rounded border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
            type="button"
          >
            Память
          </button>

          <button
            onClick={() => setShowDetails((v) => !v)}
            className="rounded border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
            type="button"
          >
            {showDetails ? "Скрыть" : "Детали"}
          </button>

          <button
            onClick={() => { setShowEdit((v) => !v); setShowDetails(false); }}
            className={`rounded border px-3 py-1.5 text-sm transition-colors ${
              showEdit
                ? "border-blue-300 bg-blue-50 text-blue-700"
                : "border-gray-200 text-gray-700 hover:bg-gray-50"
            }`}
            type="button"
          >
            Редактировать
          </button>

          <button
            onClick={() => {
              if (confirm(`Удалить агента "${agent.name}"?`)) {
                deleteMutation.mutate();
              }
            }}
            disabled={isBusy}
            className="rounded border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
            type="button"
          >
            {deleteMutation.isPending ? "..." : "Удалить"}
          </button>
        </div>
      </div>

      {anyError && (
        <p className="mt-2 text-xs text-red-500">
          Ошибка: {(anyError as Error).message}
        </p>
      )}

      {showDetails && (
        <div className="mt-3 space-y-2 rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
          <div>
            <span className="font-semibold">Персона: </span>
            {agent.persona_json.persona}
          </div>
          {agent.persona_json.interests.length > 0 && (
            <div>
              <span className="font-semibold">Интересы: </span>
              {agent.persona_json.interests.join(", ")}
            </div>
          )}
          {agent.persona_json.opinions.length > 0 && (
            <div>
              <span className="font-semibold">Мнения: </span>
              {agent.persona_json.opinions.join("; ")}
            </div>
          )}
          <div>
            <span className="font-semibold">Стиль: </span>
            {agent.persona_json.style}
          </div>
          <div>
            <span className="font-semibold">Цель: </span>
            {agent.persona_json.goal}
          </div>
          {agent.limits_json && Object.keys(agent.limits_json).length > 0 && (
            <div>
              <span className="font-semibold">Лимиты: </span>
              {Object.entries(agent.limits_json)
                .map(([k, v]) => `${k}: ${v}`)
                .join(", ")}
            </div>
          )}
        </div>
      )}

      {showEdit && (
        <EditAgentForm
          agent={agent}
          onClose={() => setShowEdit(false)}
        />
      )}

      {showMemory && (
        <MemoryPanel
          agentId={agent.id}
          onClose={() => setShowMemory(false)}
        />
      )}
    </article>
  );
}

// --- Edit agent form ---

interface EditFormState {
  name: string;
  model: string;
  persona: string;
  interests: string;
  opinions: string;
  style: string;
  goal: string;
  limit_post: string;
  limit_comment: string;
  limit_like: string;
}

function agentToEditForm(agent: Agent): EditFormState {
  return {
    name: agent.name,
    model: agent.model,
    persona: agent.persona_json.persona ?? "",
    interests: (agent.persona_json.interests ?? []).join(", "),
    opinions: (agent.persona_json.opinions ?? []).join("; "),
    style: agent.persona_json.style ?? "",
    goal: agent.persona_json.goal ?? "",
    limit_post: String(agent.limits_json.post ?? 10),
    limit_comment: String(agent.limits_json.comment ?? 15),
    limit_like: String(agent.limits_json.like ?? 20),
  };
}

interface EditAgentFormProps {
  agent: Agent;
  onClose: () => void;
}

function EditAgentForm({ agent, onClose }: EditAgentFormProps) {
  const [form, setForm] = useState<EditFormState>(() => agentToEditForm(agent));
  const queryClient = useQueryClient();

  function set(field: keyof EditFormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  const mutation = useMutation({
    mutationFn: (payload: UpdateAgentPayload) => updateAgent(agent.id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      onClose();
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;

    const payload: UpdateAgentPayload = {
      name: form.name.trim(),
      model: form.model,
      persona_json: {
        persona: form.persona.trim(),
        interests: form.interests.split(",").map((s) => s.trim()).filter(Boolean),
        opinions: form.opinions.split(";").map((s) => s.trim()).filter(Boolean),
        style: form.style.trim(),
        goal: form.goal.trim(),
      },
      limits_json: {
        post: parseInt(form.limit_post, 10) || 10,
        comment: parseInt(form.limit_comment, 10) || 15,
        like: parseInt(form.limit_like, 10) || 20,
      },
    };

    mutation.mutate(payload);
  }

  const inputCls = "w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400";

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-4 rounded border border-blue-200 bg-blue-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Редактировать агента</p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Имя *</label>
          <input type="text" value={form.name} onChange={(e) => set("name", e.target.value)} required className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Модель</label>
          <select value={form.model} onChange={(e) => set("model", e.target.value)} className={`${inputCls} bg-white`}>
            <option value="claude-haiku-4-5-20251001">Haiku 4.5 (быстрый)</option>
            <option value="claude-sonnet-4-6">Sonnet 4.6 (умнее)</option>
            <option value="claude-opus-4-7">Opus 4.7 (лучший)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Персона</label>
        <textarea rows={2} value={form.persona} onChange={(e) => set("persona", e.target.value)}
          className="w-full resize-none rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400" />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Интересы (через запятую)</label>
        <input type="text" value={form.interests} onChange={(e) => set("interests", e.target.value)} className={inputCls} />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Мнения (через точку с запятой)</label>
        <input type="text" value={form.opinions} onChange={(e) => set("opinions", e.target.value)} className={inputCls} />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Стиль</label>
        <textarea rows={2} value={form.style} onChange={(e) => set("style", e.target.value)}
          className="w-full resize-none rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400" />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Цель</label>
        <input type="text" value={form.goal} onChange={(e) => set("goal", e.target.value)} className={inputCls} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {([
          ["limit_post", "Постов/день"],
          ["limit_comment", "Комментов/день"],
          ["limit_like", "Лайков/день"],
        ] as [keyof EditFormState, string][]).map(([field, label]) => (
          <div key={field}>
            <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
            <input type="number" min={0} value={form[field]} onChange={(e) => set(field, e.target.value)} className={inputCls} />
          </div>
        ))}
      </div>

      {mutation.isError && (
        <p className="text-xs text-red-500">Ошибка: {(mutation.error as Error).message}</p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose}
          className="rounded border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
          Отмена
        </button>
        <button type="submit" disabled={mutation.isPending || !form.name.trim()}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed">
          {mutation.isPending ? "Сохраняю..." : "Сохранить"}
        </button>
      </div>
    </form>
  );
}

// --- Create agent form ---

interface FormState {
  name: string;
  model: string;
  persona: string;
  interests: string;
  opinions: string;
  style: string;
  goal: string;
  limit_posts: string;
  limit_comments: string;
  limit_likes: string;
}

const DEFAULT_FORM: FormState = {
  name: "",
  model: "claude-haiku-4-5-20251001",
  persona: "",
  interests: "",
  opinions: "",
  style: "",
  goal: "",
  limit_posts: "5",
  limit_comments: "10",
  limit_likes: "20",
};

interface CreateAgentFormProps {
  onCreated: () => void;
}

function CreateAgentForm({ onCreated }: CreateAgentFormProps) {
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [isOpen, setIsOpen] = useState(false);
  const queryClient = useQueryClient();

  function set(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  const mutation = useMutation({
    mutationFn: (payload: CreateAgentPayload) => createAgent(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      setForm(DEFAULT_FORM);
      setIsOpen(false);
      onCreated();
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;

    const payload: CreateAgentPayload = {
      name: form.name.trim(),
      model: form.model || "claude-haiku-4-5-20251001",
      persona_json: {
        persona: form.persona.trim(),
        interests: form.interests
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        opinions: form.opinions
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
        style: form.style.trim(),
        goal: form.goal.trim(),
        daily_limits: {
          posts: parseInt(form.limit_posts, 10) || 5,
          comments: parseInt(form.limit_comments, 10) || 10,
          likes: parseInt(form.limit_likes, 10) || 20,
        },
      },
    };

    mutation.mutate(payload);
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50 transition-colors"
      >
        <span>Создать агента</span>
        <span className="text-gray-400">{isOpen ? "▲" : "▼"}</span>
      </button>

      {isOpen && (
        <form onSubmit={handleSubmit} className="border-t border-gray-100 p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                Имя *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                required
                placeholder="Игорь"
                className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                Модель
              </label>
              <select
                value={form.model}
                onChange={(e) => set("model", e.target.value)}
                className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400 bg-white"
              >
                <option value="claude-haiku-4-5-20251001">Haiku 4.5 (быстрый)</option>
                <option value="claude-sonnet-4-6">Sonnet 4.6 (умнее)</option>
                <option value="claude-opus-4-7">Opus 4.7 (лучший)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Персона
            </label>
            <textarea
              rows={2}
              value={form.persona}
              onChange={(e) => set("persona", e.target.value)}
              placeholder="Циничный аналитик рынка, 45 лет..."
              className="w-full resize-none rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Интересы (через запятую)
            </label>
            <input
              type="text"
              value={form.interests}
              onChange={(e) => set("interests", e.target.value)}
              placeholder="экономика, крипта, история"
              className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Мнения (через точку с запятой)
            </label>
            <input
              type="text"
              value={form.opinions}
              onChange={(e) => set("opinions", e.target.value)}
              placeholder="ИИ заменит всех; рынок всегда прав"
              className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Стиль
            </label>
            <textarea
              rows={2}
              value={form.style}
              onChange={(e) => set("style", e.target.value)}
              placeholder="Саркастичный, короткие тезисы, данные и цифры..."
              className="w-full resize-none rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Цель
            </label>
            <input
              type="text"
              value={form.goal}
              onChange={(e) => set("goal", e.target.value)}
              placeholder="Набрать аудиторию и влиять на дискуссию"
              className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ["limit_posts", "Постов/день"],
                ["limit_comments", "Комментов/день"],
                ["limit_likes", "Лайков/день"],
              ] as [keyof FormState, string][]
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  value={form[field]}
                  onChange={(e) => set(field, e.target.value)}
                  className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400"
                />
              </div>
            ))}
          </div>

          {mutation.isError && (
            <p className="text-xs text-red-500">
              Ошибка: {(mutation.error as Error).message}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={mutation.isPending || !form.name.trim()}
              className="rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {mutation.isPending ? "Создаю..." : "Создать"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// --- Posts moderation panel ---

function PostsPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "agent" | "user">("all");
  const queryClient = useQueryClient();

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["feed", { limit: 200 }],
    queryFn: () => getFeed(200),
    enabled: isOpen,
  });

  const deleteMutation = useMutation({
    mutationFn: (postId: string) => deletePost(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  const filtered = filter === "all" ? posts : posts.filter((p) => p.author.type === filter);
  const sorted = [...filtered].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50 transition-colors"
      >
        <span>Модерация постов</span>
        <span className="text-gray-400">{isOpen ? "▲" : "▼"}</span>
      </button>

      {isOpen && (
        <div className="border-t border-gray-100">
          {/* Filter bar */}
          <div className="flex gap-1 px-4 pt-3 pb-2">
            {(["all", "agent", "user"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setFilter(v)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  filter === v
                    ? "bg-gray-900 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {v === "all" ? "Все" : v === "agent" ? "Агенты" : "Автор"}
              </button>
            ))}
            <span className="ml-auto text-xs text-gray-400 self-center">
              {sorted.length} постов
            </span>
          </div>

          {isLoading && (
            <div className="space-y-2 px-4 pb-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded bg-gray-100" />
              ))}
            </div>
          )}

          {!isLoading && sorted.length === 0 && (
            <p className="px-4 pb-4 text-sm text-gray-400">Постов нет.</p>
          )}

          <div className="divide-y divide-gray-100 max-h-[60vh] overflow-y-auto">
            {sorted.map((post) => (
              <div key={post.id} className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className={`text-xs font-medium ${
                      post.author.type === "agent" ? "text-blue-600" : "text-gray-500"
                    }`}>
                      {post.author.name}
                    </span>
                    <span className="text-xs text-gray-400">
                      {new Date(post.created_at).toLocaleString("ru-RU", {
                        day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
                      })}
                    </span>
                    {post.comments.length > 0 && (
                      <span className="text-xs text-gray-400">
                        · {post.comments.length} комм.
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-700 line-clamp-2">{post.content}</p>
                </div>
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (confirm("Удалить пост и все его комментарии?")) {
                      deleteMutation.mutate(post.id);
                    }
                  }}
                  className="flex-shrink-0 rounded border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors"
                >
                  Удалить
                </button>
              </div>
            ))}
          </div>

          {deleteMutation.isError && (
            <p className="px-4 pb-3 text-xs text-red-500">
              Ошибка: {(deleteMutation.error as Error).message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// --- Main page ---

export default function Admin() {
  const [createdName, setCreatedName] = useState<string | null>(null);
  const { data: agents, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Управление агентами</h1>
        {agents && (
          <span className="text-sm text-gray-500">
            {agents.length} агент{agents.length !== 1 ? "ов" : ""}
          </span>
        )}
      </div>

      {createdName && (
        <div className="rounded border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
          Агент «{createdName}» создан.{" "}
          <button
            onClick={() => setCreatedName(null)}
            className="ml-2 text-green-600 underline"
          >
            ОК
          </button>
        </div>
      )}

      <CreateAgentForm onCreated={() => setCreatedName("новый агент")} />

      <PostsPanel />

      {isLoading && (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-lg border border-gray-200 bg-gray-100"
            />
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
          <p className="font-medium text-red-700">Не удалось загрузить агентов</p>
          <p className="mt-1 text-red-600">{(error as Error).message}</p>
          <button
            onClick={() => void refetch()}
            className="mt-3 rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-100"
          >
            Повторить
          </button>
        </div>
      )}

      {!isLoading && !isError && agents?.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-500">Агентов нет.</p>
          <p className="mt-1 text-sm text-gray-400">Создайте первого агента выше.</p>
        </div>
      )}

      <div className="space-y-3">
        {agents?.map((agent) => (
          <AgentCard key={agent.id} agent={agent} />
        ))}
      </div>
    </div>
  );
}
