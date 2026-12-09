import {
  Copy,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useI18n } from "../i18n";
import { threads as mockThreads } from "../mock/data";
import {
  canUseAdb,
  querySms,
  rowsToThreads,
} from "../lib/adb";
import { PageBar } from "../components/PageBar";
import { StatusPill } from "../components/StatusPill";

export function Messages({
  notify,
  serial,
  refreshKey = 0,
  focusAddress = null,
  onFocusHandled,
}: {
  notify: (message: string) => void;
  serial: string | null;
  refreshKey?: number;
  focusAddress?: string | null;
  onFocusHandled?: () => void;
}) {
  const { t, lang } = useI18n();
  const [activeId, setActiveId] = useState(mockThreads[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [liveThreads, setLiveThreads] = useState<typeof mockThreads | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!canUseAdb() || !serial) {
      setLiveThreads(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLiveThreads([]);
    setError(null);

    querySms(serial)
      .then((rows) => {
        if (!cancelled) {
          setLiveThreads(rowsToThreads(rows, lang));
          setError(null);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setLiveThreads([]);
          setError(String(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [serial, lang, refreshKey]);

  const displayThreads = liveThreads ?? mockThreads;

  useEffect(() => {
    if (!focusAddress) return;
    if (!displayThreads.some((thread) => thread.id === focusAddress)) return;
    setActiveId(focusAddress);
    onFocusHandled?.();
  }, [displayThreads, focusAddress, onFocusHandled]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return displayThreads;
    return displayThreads.filter((thread) => {
      const haystack = `${thread.name} ${thread.address} ${thread.snippet}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [displayThreads, query]);

  const activeThread =
    filtered.find((thread) => thread.id === activeId) ?? filtered[0] ?? null;

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {}
    notify(t("messages.copied"));
  };

  const dateLabel = (message: { time: string; dateLabel?: string }) => {
    if (message.dateLabel) return message.dateLabel;
    if (message.time.startsWith("昨天")) return t("messages.yesterday");
    if (message.time.startsWith("今天")) return t("messages.today");
    const match = message.time.match(/^(\d+月\d+日)/);
    return match?.[1] ?? t("messages.today");
  };

  return (
    <div className="page messages-page">
      <PageBar
        title={t("nav.messages")}
        meta={
          loading
            ? t("messages.loading")
            : `${displayThreads.length} ${t("common.threads")}`
        }
        status={<StatusPill label={t("messages.readOnly")} tone="idle" />}
        actions={
          <>
            <div className="search-field">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("messages.search")}
                aria-label={t("messages.search")}
              />
            </div>
            <button
              className="icon-button"
              onClick={() => notify(t("toast.refreshed"))}
              aria-label={t("common.refresh")}
              title={t("common.refresh")}
            >
              <RefreshCw size={15} />
            </button>
          </>
        }
      />

      {error ? <div className="inline-alert">{error}</div> : null}

      <div className="messages-layout">
        <section className="panel thread-panel">
          <div className="thread-list">
            {filtered.map((thread) => (
              <button
                key={thread.id}
                className={`thread-row ${activeThread?.id === thread.id ? "is-active" : ""}`}
                onClick={() => setActiveId(thread.id)}
              >
                <span
                  className="thread-avatar"
                  style={{ "--hue": thread.hue } as CSSProperties}
                >
                  {thread.initials}
                </span>
                <span className="thread-copy">
                  <span className="thread-name-row">
                    <strong>{thread.name}</strong>
                    <span className="thread-time mono">{thread.time}</span>
                  </span>
                  <span className="thread-snippet">{thread.snippet}</span>
                  <span className="thread-meta">
                    <span className="sim-tag">{thread.sim}</span>
                    {thread.unread > 0 ? (
                      <span className="unread-badge">{thread.unread}</span>
                    ) : null}
                  </span>
                </span>
              </button>
            ))}
            {loading ? (
              <div className="thread-empty">
                <MessageSquare size={18} />
                <span>{t("messages.loading")}</span>
              </div>
            ) : !filtered.length ? (
              <div className="thread-empty">
                <Search size={18} />
                <span>{t("messages.noResults")}</span>
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel conversation-panel">
          {activeThread ? (
            <>
              <header className="conversation-head">
                <div className="conversation-identity">
                  <span
                    className="thread-avatar large"
                    style={{ "--hue": activeThread.hue } as CSSProperties}
                  >
                    {activeThread.initials}
                  </span>
                  <div>
                    <strong>{activeThread.name}</strong>
                    <span className="mono">{activeThread.address}</span>
                  </div>
                </div>
                <div className="conversation-meta">
                  <span className="sim-tag">{activeThread.sim}</span>
                  <button
                    className="icon-button tiny"
                    onClick={() => void copyCode(activeThread.address)}
                    title={t("common.copy")}
                    aria-label={t("common.copy")}
                  >
                    <Copy size={13} />
                  </button>
                </div>
              </header>

              <div className="message-list">
                {activeThread.messages.map((message, index) => {
                  const label = dateLabel(message);
                  const previous = activeThread.messages[index - 1];
                  const showDivider = !previous || dateLabel(previous) !== label;
                  return (
                    <div key={message.id}>
                      {showDivider ? (
                        <div className="date-divider">
                          <span>{label}</span>
                        </div>
                      ) : null}
                      <div className={`message-row ${message.direction}`}>
                        <div className="message-bubble">
                          <p>{message.body}</p>
                          {message.code ? (
                            <div className="code-block">
                              <strong className="mono">{message.code}</strong>
                              <button
                                className="btn tiny ghost"
                                onClick={() => void copyCode(message.code!)}
                              >
                                <Copy size={12} />
                                {t("messages.copyCode")}
                              </button>
                            </div>
                          ) : null}
                          <span className="message-time mono">{message.time}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="composer disabled">
                <Lock size={14} />
                <input
                  disabled
                  placeholder={t("messages.composerDisabled")}
                  aria-label={t("messages.composerDisabled")}
                />
                <button className="btn" disabled>
                  <MessageSquare size={14} />
                  {t("messages.readOnly")}
                </button>
              </div>
            </>
          ) : (
            <div className="conversation-empty">
              <span className="empty-icon">
                <MessageSquare size={22} />
              </span>
              <strong>{t("messages.select")}</strong>
              <span>{t("messages.noResults")}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
