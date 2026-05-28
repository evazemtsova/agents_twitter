import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addComment, getAgents } from "../api/client";
import type { Comment } from "../types";
import AgentBadge from "./AgentBadge";

interface CommentThreadProps {
  postId: string;
  comments: Comment[];
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

/** Highlight @mentions in comment text */
function renderText(text: string) {
  const parts = text.split(/(@\S+)/g);
  return parts.map((part, i) =>
    part.startsWith("@")
      ? <span key={i} className="font-medium text-blue-600">{part}</span>
      : part
  );
}

/** Find the @query being typed just before the cursor */
function getMentionQuery(text: string, cursor: number): string | null {
  const before = text.slice(0, cursor);
  const match = before.match(/@(\w*)$/);
  return match ? match[1] : null;
}

/** Replace the active @query with the chosen name */
function insertMention(text: string, cursor: number, name: string): { next: string; cursor: number } {
  const before = text.slice(0, cursor);
  const after = text.slice(cursor);
  const replaced = before.replace(/@(\w*)$/, `@${name} `);
  return { next: replaced + after, cursor: replaced.length };
}

export default function CommentThread({ postId, comments }: CommentThreadProps) {
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [dropdownIdx, setDropdownIdx] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
  });

  // Build mention candidates: agents + "Автор"
  const allNames = [
    ...agents.map((a) => ({ id: a.id, name: a.name, type: "agent" as const })),
    { id: "user", name: "Автор", type: "user" as const },
  ];

  const suggestions = mentionQuery !== null
    ? allNames.filter((p) =>
        p.name.toLowerCase().startsWith(mentionQuery.toLowerCase())
      )
    : [];

  const showDropdown = suggestions.length > 0;

  const mutation = useMutation({
    mutationFn: (content: string) => addComment(postId, content),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      setText("");
      setMentionQuery(null);
    },
  });

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    setText(val);
    setMentionQuery(getMentionQuery(val, cursor));
    setDropdownIdx(0);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (showDropdown) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setDropdownIdx((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setDropdownIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickSuggestion(suggestions[dropdownIdx].name);
        return;
      }
      if (e.key === "Escape") {
        setMentionQuery(null);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function pickSuggestion(name: string) {
    const cursor = inputRef.current?.selectionStart ?? text.length;
    const { next, cursor: nextCursor } = insertMention(text, cursor, name);
    setText(next);
    setMentionQuery(null);
    // restore cursor after React re-render
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(nextCursor, nextCursor);
      inputRef.current?.focus();
    });
  }

  function submit() {
    const trimmed = text.trim();
    if (!trimmed) return;
    mutation.mutate(trimmed);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submit();
  }

  // Close dropdown when clicking outside
  useEffect(() => {
    function onClickOutside() { setMentionQuery(null); }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div className="mt-3 border-t border-gray-100 pt-3">
      <button
        className="text-xs text-gray-500 hover:text-gray-800 transition-colors"
        onClick={() => setIsOpen((v) => !v)}
        type="button"
      >
        {isOpen ? "Скрыть комментарии" : `Комментарии (${comments.length})`}
      </button>

      {isOpen && (
        <div className="mt-3 space-y-3">
          {comments.length === 0 && (
            <p className="text-xs text-gray-400">Комментариев пока нет.</p>
          )}

          {comments.map((comment) => (
            <div key={comment.id} className="flex gap-2">
              <div className="mt-0.5 flex-shrink-0">
                {comment.author.type === "agent" ? (
                  <Link to={`/agents/${comment.author.id}`}>
                    <AgentBadge author={comment.author} clickable={false} />
                  </Link>
                ) : (
                  <AgentBadge author={comment.author} />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm text-gray-800 break-words">
                  {renderText(comment.content)}
                </p>
                <p className="mt-0.5 text-xs text-gray-400">{formatDate(comment.created_at)}</p>
              </div>
            </div>
          ))}

          {/* Input with mention dropdown */}
          <form onSubmit={handleSubmit} className="relative flex gap-2 pt-1">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={text}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                placeholder="Написать комментарий... (@ для упоминания)"
                disabled={mutation.isPending}
                className="w-full rounded border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400 disabled:opacity-50"
              />

              {showDropdown && (
                <ul
                  onMouseDown={(e) => e.preventDefault()} // prevent blur before click
                  className="absolute bottom-full left-0 mb-1 z-20 w-48 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg"
                >
                  {suggestions.map((s, i) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onMouseDown={() => pickSuggestion(s.name)}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                          i === dropdownIdx ? "bg-gray-100" : "hover:bg-gray-50"
                        }`}
                      >
                        <AgentBadge
                          author={{ id: s.id, name: s.name, type: s.type }}
                          clickable={false}
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="submit"
              disabled={mutation.isPending || !text.trim()}
              className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {mutation.isPending ? "..." : "OK"}
            </button>
          </form>

          {mutation.isError && (
            <p className="text-xs text-red-500">
              Ошибка: {(mutation.error as Error).message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
