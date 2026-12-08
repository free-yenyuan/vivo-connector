import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Download,
  File,
  FileArchive,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  Laptop,
  Music,
  Package,
  Pause,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { useI18n } from "../i18n";
import {
  localFiles,
  phoneFiles as mockPhoneFiles,
  transfers as seedTransfers,
} from "../mock/data";
import {
  canUseAdb,
  listFiles,
  remoteFilesToEntries,
} from "../lib/adb";
import type { FileEntry, FileKind, Transfer } from "../types";
import { PageBar } from "../components/PageBar";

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

function FileRow({
  entry,
  selected,
  onSelect,
  onAction,
  actionLabel,
}: {
  entry: FileEntry;
  selected: boolean;
  onSelect: () => void;
  onAction: () => void;
  actionLabel: string;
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
          {entry.meta ?? entry.modified}
          {entry.size ? (
            <>
              <span className="dot-sep">·</span>
              {entry.size}
            </>
          ) : null}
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
        {actionLabel.toLowerCase().includes("upload") ? (
          <ArrowUpFromLine size={14} />
        ) : (
          <ArrowDownToLine size={14} />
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
  const { t } = useI18n();
  const [phoneSelected, setPhoneSelected] = useState("f7");
  const [localSelected, setLocalSelected] = useState("l4");
  const [dragging, setDragging] = useState(false);
  const [transferList] = useState<Transfer[]>(seedTransfers);
  const [remoteFiles, setRemoteFiles] = useState<FileEntry[] | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!canUseAdb() || !serial) {
      setRemoteFiles(null);
      setRemoteError(null);
      return;
    }

    let cancelled = false;
    listFiles(serial, "/sdcard")
      .then((files) => {
        if (!cancelled) {
          setRemoteFiles(remoteFilesToEntries(files));
          setRemoteError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setRemoteFiles([]);
          setRemoteError(String(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [serial]);

  const displayPhoneFiles = remoteFiles ?? mockPhoneFiles;
  const total = storageTotal;
  const free = storageFree;
  const activePhoneSelected = displayPhoneFiles.some(
    (file) => file.id === phoneSelected,
  )
    ? phoneSelected
    : displayPhoneFiles[0]?.id ?? "";

  return (
    <div className="page">
      <PageBar
        title={t("nav.files")}
        meta={
          total > 0
            ? `${free} GB ${t("files.free")} · ${total} GB`
            : t("files.storageUnknown")
        }
        actions={
          <>
            <button className="btn ghost" onClick={() => notify(t("toast.newFolder"))}>
              <FolderPlus size={14} />
              {t("files.newFolder")}
            </button>
            <button className="btn primary" onClick={() => notify(t("toast.upload"))}>
              <Upload size={14} />
              {t("files.upload")}
            </button>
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

      {remoteError ? <div className="inline-alert">{remoteError}</div> : null}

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
            notify(t("toast.upload"));
          }}
        >
          <div className="pane-head">
            <div className="pane-title">
              <span className="pane-icon">
                <Smartphone size={15} />
              </span>
              <div>
                <strong>{t("files.phone")}</strong>
                <span className="mono">{t("files.phonePath")}</span>
              </div>
            </div>
          </div>
          <div className="path-bar">
            <span className="path-crumb">/sdcard</span>
          </div>
          <div className="file-list">
            {displayPhoneFiles.map((entry) => (
              <FileRow
                key={entry.id}
                entry={entry}
                selected={activePhoneSelected === entry.id}
                onSelect={() => setPhoneSelected(entry.id)}
                onAction={() => notify(t("toast.download"))}
                actionLabel={t("files.download")}
              />
            ))}
          </div>
          <div className="pane-foot">
            <span>
              {displayPhoneFiles.length} {t("files.items")}
            </span>
            <span className="mono">{t("common.dragDrop")}</span>
          </div>
          {dragging ? (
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
                <span className="mono">{t("files.localPath")}</span>
              </div>
            </div>
          </div>
          <div className="path-bar">
            <span className="path-crumb">This PC / Downloads</span>
          </div>
          <div className="file-list">
            {localFiles.map((entry) => (
              <FileRow
                key={entry.id}
                entry={entry}
                selected={localSelected === entry.id}
                onSelect={() => setLocalSelected(entry.id)}
                onAction={() => notify(t("toast.upload"))}
                actionLabel={t("files.upload")}
              />
            ))}
          </div>
          <div className="pane-foot">
            <span>{localFiles.length} {t("files.items")}</span>
            <span className="mono">USB 2.0</span>
          </div>
        </section>
      </div>

      <section className="panel transfers-panel">
        <div className="panel-head">
          <div>
            <h2>{t("files.transfers")}</h2>
          </div>
          <span className="mono subtle">
            2 {t("common.files")} · 132.2 MB
          </span>
        </div>
        <div className="transfer-list">
          {transferList.map((transfer) => (
            <div className="transfer-row" key={transfer.id}>
              <span className={`file-icon ${transfer.name.endsWith(".jpg") ? "image" : "video"}`}>
                {transfer.name.endsWith(".jpg") ? (
                  <FileImage size={15} />
                ) : (
                  <FileVideo size={15} />
                )}
              </span>
              <span className="transfer-name">
                <strong>{transfer.name}</strong>
                <span className="mono">
                  {transfer.direction === "down" ? (
                    <Download size={11} />
                  ) : (
                    <Upload size={11} />
                  )}
                  {transfer.size}
                  <span className="dot-sep">·</span>
                  {transfer.state === "done"
                    ? t("files.done")
                    : `${transfer.progress}%`}
                </span>
              </span>
              <span className="transfer-progress">
                <span
                  className={`transfer-bar ${transfer.state === "done" ? "is-done" : ""}`}
                  style={{ "--p": `${transfer.progress}%` } as CSSProperties}
                >
                  <span />
                </span>
              </span>
              <span className="transfer-actions">
                {transfer.state === "done" ? (
                  <Check size={14} className="accent" />
                ) : (
                  <>
                    <button
                      className="icon-button tiny"
                      aria-label={t("files.cancel")}
                      onClick={() => notify(t("files.cancel"))}
                    >
                      <Pause size={12} />
                    </button>
                    <button
                      className="icon-button tiny"
                      aria-label={t("files.cancel")}
                      onClick={() => notify(t("files.cancel"))}
                    >
                      <X size={12} />
                    </button>
                  </>
                )}
                <button
                  className="icon-button tiny"
                  aria-label={t("files.delete")}
                  onClick={() => notify(t("files.delete"))}
                >
                  <Trash2 size={12} />
                </button>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
