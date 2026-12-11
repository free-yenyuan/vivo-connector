import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  File,
  FileArchive,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  Laptop,
  Loader2,
  Music,
  Package,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { useI18n } from "../i18n";
import {
  localFiles as mockLocalFiles,
  phoneFiles as mockPhoneFiles,
  transfers as seedTransfers,
} from "../mock/data";
import {
  canUseAdb,
  fileKind,
  formatBytes,
  listFiles,
  remoteFilesToEntries,
} from "../lib/adb";
import {
  createRemoteDir,
  defaultLocalDir,
  listLocalFiles,
  startPull,
  startPush,
  toLocalEntry,
  type FileTransferEvent,
  type TransferStart,
} from "../lib/files";
import type { FileEntry, FileKind, Transfer } from "../types";
import { PageBar } from "../components/PageBar";

const PHONE_ROOT = "/sdcard";

function FileKindIcon({ kind }: { kind: FileKind }) {
  const props = { size: 16, strokeWidth: 1.7 };
  switch (kind) {
    case "folder":
      return <Folder {...props} />;
    case "image":
      return <FileImage {...props} />;
    case "video":
      return <FileVideo {...props} />;
    case "audio":
      return <Music {...props} />;
    case "document":
      return <FileText {...props} />;
    case "archive":
      return <FileArchive {...props} />;
    case "apk":
      return <Package {...props} />;
    default:
      return <File {...props} />;
  }
}

function remoteJoin(base: string, name: string) {
  return `${base.replace(/\/+$/, "")}/${name}`;
}

function remoteParent(path: string) {
  if (path === PHONE_ROOT) return null;
  const index = path.lastIndexOf("/");
  if (index <= PHONE_ROOT.length) return PHONE_ROOT;
  return path.slice(0, index);
}

function FileRow({
  entry,
  selected,
  onSelect,
  onAction,
  actionLabel,
  actionKind,
}: {
  entry: FileEntry;
  selected: boolean;
  onSelect: () => void;
  onAction: () => void;
  actionLabel: string;
  actionKind: "upload" | "download" | "open";
}) {
  return (
    <div
      className={`file-row ${selected ? "is-selected" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onDoubleClick={onAction}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <span className={`file-icon ${entry.kind}`}>
        <FileKindIcon kind={entry.kind} />
      </span>
      <span className="file-name">
        <strong>{entry.name}</strong>
        <em>
          {entry.meta}
          {entry.meta && entry.size ? <span className="dot-sep">·</span> : null}
          {entry.size}
        </em>
      </span>
      <span className="file-modified mono">{entry.modified}</span>
      <button
        className="file-action"
        onClick={(event) => {
          event.stopPropagation();
          onAction();
        }}
        aria-label={actionLabel}
        title={actionLabel}
      >
        {actionKind === "upload" ? (
          <ArrowUpFromLine size={14} />
        ) : actionKind === "download" ? (
          <ArrowDownToLine size={14} />
        ) : (
          <ChevronRight size={14} />
        )}
      </button>
    </div>
  );
}

export function Files({
  notify,
  serial,
  storageTotal,
  storageFree,
}: {
  notify: (message: string) => void;
  serial: string | null;
  storageTotal: number;
  storageFree: number;
}) {
  const { t, lang } = useI18n();
  const live = canUseAdb();

  const [phonePath, setPhonePath] = useState(PHONE_ROOT);
  const [phoneEntries, setPhoneEntries] = useState<FileEntry[] | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [localPath, setLocalPath] = useState<string | null>(null);
  const [localEntries, setLocalEntries] = useState<FileEntry[] | null>(null);
  const [localParent, setLocalParent] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localLoading, setLocalLoading] = useState(false);
  const [phoneSelected, setPhoneSelected] = useState(live ? "" : "f7");
  const [localSelected, setLocalSelected] = useState(live ? "" : "l4");
  const [transfers, setTransfers] = useState<Transfer[]>(
    live ? [] : seedTransfers,
  );
  const [dragging, setDragging] = useState(false);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [phoneRevision, setPhoneRevision] = useState(0);
  const [localRevision, setLocalRevision] = useState(0);

  useEffect(() => {
    if (!live) return;
    if (!serial) {
      setPhoneEntries(null);
      setPhoneError(null);
      setPhoneLoading(false);
      return;
    }

    let cancelled = false;
    setPhoneLoading(true);
    listFiles(serial, phonePath)
      .then((files) => {
        if (cancelled) return;
        setPhoneEntries(remoteFilesToEntries(files));
        setPhoneError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setPhoneEntries([]);
        setPhoneError(String(error));
      })
      .finally(() => {
        if (!cancelled) setPhoneLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [live, serial, phonePath, phoneRevision]);

  useEffect(() => {
    if (!live) return;
    if (localPath === null) {
      let cancelled = false;
      defaultLocalDir()
        .then((path) => {
          if (!cancelled) setLocalPath(path);
        })
        .catch(() => {
          if (!cancelled) setLocalPath("");
        });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setLocalLoading(true);
    listLocalFiles(localPath)
      .then((listing) => {
        if (cancelled) return;
        setLocalEntries(listing.entries.map((entry) => toLocalEntry(entry, lang)));
        setLocalParent(listing.parent);
        setLocalError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLocalEntries([]);
        setLocalError(String(error));
      })
      .finally(() => {
        if (!cancelled) setLocalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [live, localPath, localRevision, lang]);

  const upsertTransfer = useCallback((start: TransferStart) => {
    setTransfers((current) => {
      if (current.some((item) => item.id === start.id)) return current;
      const transfer: Transfer = {
        id: start.id,
        name: start.name,
        direction: start.direction,
        progress: 0,
        state: "active",
        size: formatBytes(start.bytes),
      };
      return [transfer, ...current];
    });
  }, []);

  useEffect(() => {
    if (!live) return;
    let disposed = false;

    const unlisten = listen<FileTransferEvent>("file-transfer", (event) => {
      if (disposed) return;
      const payload = event.payload;
      const transfer: Transfer = {
        id: payload.id,
        name: payload.name,
        direction: payload.direction,
        progress: payload.state === "done" ? 100 : payload.progress,
        state: payload.state,
        size: formatBytes(payload.bytes),
        error: payload.error ?? undefined,
      };

      setTransfers((current) => {
        if (!current.some((item) => item.id === payload.id)) {
          return [transfer, ...current];
        }
        return current.map((item) =>
          item.id === payload.id ? transfer : item,
        );
      });

      if (payload.state === "done") {
        if (payload.direction === "up") {
          setPhoneRevision((value) => value + 1);
        } else {
          setLocalRevision((value) => value + 1);
        }
        notify(
          payload.direction === "up"
            ? t("files.uploadDone", { name: payload.name })
            : t("files.downloadDone", { name: payload.name }),
        );
      } else if (payload.state === "error") {
        notify(
          t("files.transferFailed", {
            reason: payload.error ?? t("files.failed"),
          }),
        );
      }
    });

    return () => {
      disposed = true;
      void unlisten.then((dispose) => dispose());
    };
  }, [live, notify, t]);

  const uploadEntry = useCallback(
    async (entry: FileEntry) => {
      if (!live) {
        notify(t("toast.upload"));
        return;
      }
      if (!serial) {
        notify(t("files.noDevice"));
        return;
      }
      if (!entry.path) {
        notify(t("files.selectFile"));
        return;
      }

      try {
        const start = await startPush(serial, entry.path, phonePath);
        upsertTransfer(start);
        notify(t("files.uploading", { name: start.name }));
      } catch (error) {
        notify(t("files.transferFailed", { reason: String(error) }));
      }
    },
    [live, notify, phonePath, serial, t, upsertTransfer],
  );

  const downloadEntry = useCallback(
    async (entry: FileEntry) => {
      if (!live) {
        notify(t("toast.download"));
        return;
      }
      if (!serial) {
        notify(t("files.noDevice"));
        return;
      }

      try {
        const target = localPath || (await defaultLocalDir());
        const start = await startPull(
          serial,
          remoteJoin(phonePath, entry.name),
          target,
        );
        upsertTransfer(start);
        notify(t("files.downloading", { name: start.name }));
      } catch (error) {
        notify(t("files.transferFailed", { reason: String(error) }));
      }
    },
    [live, localPath, notify, phonePath, serial, t, upsertTransfer],
  );

  const onPhoneAction = (entry: FileEntry) => {
    if (entry.kind === "folder") {
      if (live) {
        setPhoneSelected("");
        setPhonePath(remoteJoin(phonePath, entry.name));
      }
      return;
    }
    void downloadEntry(entry);
  };

  const onLocalAction = (entry: FileEntry) => {
    if (entry.kind === "folder") {
      if (live && entry.path) {
        setLocalSelected("");
        setLocalPath(entry.path);
      }
      return;
    }
    void uploadEntry(entry);
  };

  const newFolder = () => {
    if (!live) {
      notify(t("toast.newFolder"));
      return;
    }
    if (!serial) {
      notify(t("files.noDevice"));
      return;
    }
    setFolderName("");
  };

  const submitFolder = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!live || !serial || folderName === null) return;

    const name = folderName.trim();
    if (!name) return;

    try {
      await createRemoteDir(serial, phonePath, name);
      setFolderName(null);
      setPhoneRevision((value) => value + 1);
      notify(t("files.folderCreated"));
    } catch (error) {
      notify(t("files.transferFailed", { reason: String(error) }));
    }
  };

  const refresh = () => {
    if (!live) {
      notify(t("toast.refreshed"));
      return;
    }
    setPhoneRevision((value) => value + 1);
    setLocalRevision((value) => value + 1);
  };

  const phoneFiles = live ? phoneEntries ?? [] : mockPhoneFiles;
  const localFiles = live ? localEntries ?? [] : mockLocalFiles;
  const activePhoneId = phoneFiles.some((entry) => entry.id === phoneSelected)
    ? phoneSelected
    : live
      ? ""
      : phoneFiles[0]?.id ?? "";
  const activeLocalId = localFiles.some((entry) => entry.id === localSelected)
    ? localSelected
    : live
      ? ""
      : localFiles[0]?.id ?? "";
  const selectedLocal =
    localFiles.find((entry) => entry.id === localSelected) ??
    (live ? null : localFiles[0] ?? null);
  const phoneParent = remoteParent(phonePath);
  const localCrumb = live
    ? localPath === null
      ? t("files.loading")
      : localPath || t("files.thisComputer")
    : t("files.localPath");

  return (
    <div className="page">
      <PageBar
        title={t("nav.files")}
        meta={
          storageTotal > 0
            ? `${storageFree} GB ${t("files.free")} · ${storageTotal} GB`
            : t("files.storageUnknown")
        }
        actions={
          <>
            <button className="btn ghost" onClick={() => void newFolder()}>
              <FolderPlus size={14} />
              {t("files.newFolder")}
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (!selectedLocal || selectedLocal.kind === "folder") {
                  notify(t("files.selectFile"));
                  return;
                }
                void uploadEntry(selectedLocal);
              }}
            >
              <Upload size={14} />
              {t("files.upload")}
            </button>
            <button
              className="icon-button"
              onClick={refresh}
              aria-label={t("common.refresh")}
              title={t("common.refresh")}
            >
              <RefreshCw size={15} />
            </button>
          </>
        }
      />

      {phoneError ? <div className="inline-alert">{phoneError}</div> : null}
      {localError ? <div className="inline-alert">{localError}</div> : null}

      <div className="files-layout">
        <section
          className={`panel file-pane ${dragging ? "is-dragging" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!live) notify(t("toast.upload"));
          }}
        >
          <div className="pane-head">
            <div className="pane-title">
              <span className="pane-icon">
                <Smartphone size={15} />
              </span>
              <div>
                <strong>{t("files.phone")}</strong>
                <span className="mono">{t("files.remoteHint")}</span>
              </div>
            </div>
          </div>
          <div className="path-bar">
            <button
              className="path-back"
              disabled={!live || phoneParent === null}
              onClick={() => {
                if (phoneParent) {
                  setPhoneSelected("");
                  setPhonePath(phoneParent);
                }
              }}
              aria-label={t("files.back")}
              title={t("files.back")}
            >
              <ChevronLeft size={14} />
            </button>
            <span className="path-crumb" title={phonePath}>
              {live ? phonePath : t("files.phonePath")}
            </span>
          </div>
          <div className="file-list">
            {live && phoneLoading && !phoneFiles.length ? (
              <div className="file-empty">
                <Loader2 size={16} className="mirror-spinner" />
                <span>{t("files.loading")}</span>
              </div>
            ) : null}
            {live && !phoneLoading && !phoneFiles.length ? (
              <div className="file-empty">
                <Folder size={16} />
                <span>{t("files.empty")}</span>
              </div>
            ) : null}
            {phoneFiles.map((entry) => (
              <FileRow
                key={entry.id}
                entry={entry}
                selected={activePhoneId === entry.id}
                onSelect={() => setPhoneSelected(entry.id)}
                onAction={() => onPhoneAction(entry)}
                actionLabel={
                  entry.kind === "folder"
                    ? t("files.open")
                    : t("files.download")
                }
                actionKind={entry.kind === "folder" ? "open" : "download"}
              />
            ))}
          </div>
          <div className="pane-foot">
            <span>
              {phoneFiles.length} {t("files.items")}
            </span>
            <span className="mono">{t("files.remoteHint")}</span>
          </div>
          {dragging && !live ? (
            <div className="drop-overlay">
              <Upload size={22} />
              <strong>{t("files.dropHint")}</strong>
            </div>
          ) : null}
        </section>

        <section className="panel file-pane">
          <div className="pane-head">
            <div className="pane-title">
              <span className="pane-icon">
                <Laptop size={15} />
              </span>
              <div>
                <strong>{t("files.computer")}</strong>
                <span className="mono">{t("files.localHint")}</span>
              </div>
            </div>
          </div>
          <div className="path-bar">
            <button
              className="path-back"
              disabled={!live || localPath === null || localPath === ""}
              onClick={() => {
                if (localPath === null || localPath === "") return;
                setLocalSelected("");
                setLocalPath(localParent ?? "");
              }}
              aria-label={t("files.back")}
              title={t("files.back")}
            >
              <ChevronLeft size={14} />
            </button>
            <span className="path-crumb" title={localCrumb}>
              {localCrumb}
            </span>
            <button
              className="path-back"
              disabled={!live || localPath === ""}
              onClick={() => {
                setLocalSelected("");
                setLocalPath("");
              }}
              aria-label={t("files.thisComputer")}
              title={t("files.thisComputer")}
            >
              <HardDrive size={14} />
            </button>
          </div>
          <div className="file-list">
            {live && localLoading && !localFiles.length ? (
              <div className="file-empty">
                <Loader2 size={16} className="mirror-spinner" />
                <span>{t("files.loading")}</span>
              </div>
            ) : null}
            {live && !localLoading && !localFiles.length ? (
              <div className="file-empty">
                <Folder size={16} />
                <span>{t("files.empty")}</span>
              </div>
            ) : null}
            {localFiles.map((entry) => (
              <FileRow
                key={entry.id}
                entry={entry}
                selected={activeLocalId === entry.id}
                onSelect={() => setLocalSelected(entry.id)}
                onAction={() => onLocalAction(entry)}
                actionLabel={
                  entry.kind === "folder" ? t("files.open") : t("files.upload")
                }
                actionKind={entry.kind === "folder" ? "open" : "upload"}
              />
            ))}
          </div>
          <div className="pane-foot">
            <span>
              {localFiles.length} {t("files.items")}
            </span>
            <span className="mono">{t("files.localHint")}</span>
          </div>
        </section>
      </div>

      <section className="panel transfers-panel">
        <div className="panel-head">
          <div>
            <h2>{t("files.transfers")}</h2>
          </div>
          <span className="mono subtle">
            {transfers.length} {t("common.files")}
          </span>
        </div>
        <div className="transfer-list">
          {transfers.length ? (
            transfers.map((transfer) => {
              const kind = fileKind(transfer.name);
              const progress =
                transfer.state === "done" ? 100 : transfer.progress;
              return (
                <div className="transfer-row" key={transfer.id}>
                  <span className={`file-icon ${kind}`}>
                    <FileKindIcon kind={kind} />
                  </span>
                  <span className="transfer-name">
                    <strong>{transfer.name}</strong>
                    <span
                      className="mono"
                      title={transfer.error ?? undefined}
                    >
                      {transfer.direction === "down" ? (
                        <Download size={11} />
                      ) : (
                        <Upload size={11} />
                      )}
                      {transfer.size}
                      <span className="dot-sep">·</span>
                      {transfer.state === "done"
                        ? t("files.done")
                        : transfer.state === "error"
                          ? t("files.failed")
                          : `${transfer.progress}%`}
                    </span>
                  </span>
                  <span className="transfer-progress">
                    <span
                      className={`transfer-bar ${
                        transfer.state === "done" ? "is-done" : ""
                      } ${transfer.state === "error" ? "is-error" : ""}`}
                      style={{ "--p": `${progress}%` } as CSSProperties}
                    >
                      <span />
                    </span>
                  </span>
                  <span className="transfer-actions">
                    {transfer.state === "active" ? (
                      <Loader2 size={14} className="mirror-spinner" />
                    ) : transfer.state === "done" ? (
                      <Check size={14} className="accent" />
                    ) : transfer.state === "error" ? (
                      <AlertCircle size={14} color="var(--danger)" />
                    ) : null}
                    <button
                      className="icon-button tiny"
                      aria-label={t("files.delete")}
                      title={t("files.delete")}
                      onClick={() =>
                        setTransfers((current) =>
                          current.filter((item) => item.id !== transfer.id),
                        )
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                </div>
              );
            })
          ) : (
            <div className="transfer-empty">{t("files.emptyTransfers")}</div>
          )}
        </div>
      </section>

      {folderName !== null ? (
        <div
          className="folder-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t("files.newFolder")}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFolderName(null);
          }}
        >
          <form
            className="folder-modal"
            onSubmit={(event) => void submitFolder(event)}
          >
            <h3>{t("files.newFolder")}</h3>
            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder={t("files.folderName")}
              aria-label={t("files.folderName")}
              onKeyDown={(event) => {
                if (event.key === "Escape") setFolderName(null);
              }}
            />
            <div className="folder-modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setFolderName(null)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={!folderName.trim()}
              >
                {t("files.newFolder")}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
