import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  File,
  FileArchive,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  Laptop,
  Loader2,
  Music,
  Package,
  Pencil,
  RefreshCw,
  Scissors,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { DragDropEvent } from "@tauri-apps/api/webview";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n";
import {
  localFiles as mockLocalFiles,
  phoneFiles as mockPhoneFiles,
} from "../mock/data";
import {
  canUseAdb,
  fileKind,
  listFiles,
  remoteFilesToEntries,
} from "../lib/adb";
import {
  copyLocal,
  copyRemote,
  createLocalDir,
  createRemoteDir,
  defaultLocalDir,
  deleteLocal,
  deleteRemote,
  listLocalFiles,
  renameLocal,
  renameRemote,
  startPull,
  startPush,
  toLocalEntry,
  type TransferStart,
} from "../lib/files";
import type { FileEntry, FileKind, Transfer } from "../types";
import { PageBar } from "../components/PageBar";

const PHONE_ROOT = "/sdcard";

const phoneListCache = new Map<string, FileEntry[]>();
const localListCache = new Map<string, FileEntry[]>();

type PaneId = "phone" | "local";

type ClipboardState = {
  pane: PaneId;
  mode: "copy" | "cut";
  items: {
    path: string;
    name: string;
    isDir: boolean;
  }[];
};

type DragPayload = {
  pane: PaneId;
  items: {
    path: string;
    name: string;
    isDir: boolean;
  }[];
};

type MenuState = {
  pane: PaneId;
  entry: FileEntry | null;
  x: number;
  y: number;
};

type RenameState = { pane: PaneId; entry: FileEntry };
type DeleteState = { pane: PaneId; entries: FileEntry[] };
type FolderState = { pane: PaneId };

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

type Crumb = { label: string; path: string };

function phoneCrumbs(path: string): Crumb[] {
  const parts = path.split("/").filter(Boolean);
  let accumulated = "";
  return parts.map((part) => {
    accumulated += `/${part}`;
    return { label: part, path: accumulated };
  });
}

function localCrumbs(path: string): Crumb[] {
  if (!path) return [];
  const parts = path.replace(/\//g, "\\").split("\\").filter(Boolean);
  let accumulated = "";
  return parts.map((part, index) => {
    accumulated =
      index === 0
        ? `${part}\\`
        : `${accumulated.replace(/\\$/, "")}\\${part}`;
    return { label: part, path: accumulated };
  });
}

function localParentPath(path: string) {
  const normalized = path.replace(/\//g, "\\").replace(/\\+$/, "");
  if (/^[A-Za-z]:$/.test(normalized)) return "";
  const index = normalized.lastIndexOf("\\");
  if (index < 0) return "";
  const parent = normalized.slice(0, index);
  return /^[A-Za-z]:$/.test(parent) ? `${parent}\\` : parent;
}

function joinLocal(parent: string, name: string) {
  if (!parent) return name;
  return `${parent.replace(/\\+$/, "")}\\${name}`;
}

function fileNameFromPath(path: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

function samePath(a: string, b: string) {
  return a.replace(/[\\/]+$/, "").toLowerCase() ===
    b.replace(/[\\/]+$/, "").toLowerCase();
}

function FileRow({
  entry,
  selected,
  dropTarget,
  onSelect,
  onAction,
  onContextMenu,
  onDragStart,
  actionLabel,
  actionKind,
  fullPath,
  pane,
}: {
  entry: FileEntry;
  selected: boolean;
  dropTarget: boolean;
  onSelect: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onAction: () => void;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onDragStart: (event: ReactDragEvent<HTMLDivElement>) => void;
  actionLabel: string;
  actionKind: "upload" | "download" | "open";
  fullPath: string;
  pane: PaneId;
}) {
  return (
    <div
      className={`file-row ${selected ? "is-selected" : ""} ${
        dropTarget ? "is-drop-target" : ""
      }`}
      role="button"
      tabIndex={0}
      draggable
      data-file-row
      data-pane={pane}
      data-dir={entry.kind === "folder" ? "true" : "false"}
      data-path={fullPath}
      onClick={onSelect}
      onDoubleClick={onAction}
      onContextMenu={onContextMenu}
      onDragStart={onDragStart}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(event as unknown as ReactMouseEvent<HTMLDivElement>);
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
        draggable={false}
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
  transfers,
  refreshKey,
  onAddTransfer,
  onRemoveTransfer,
  onCancelTransfer,
}: {
  notify: (message: string) => void;
  serial: string | null;
  storageTotal: number;
  storageFree: number;
  transfers: Transfer[];
  refreshKey: number;
  onAddTransfer: (start: TransferStart) => void;
  onRemoveTransfer: (id: string) => void;
  onCancelTransfer: (id: string) => void;
}) {
  const { t, lang } = useI18n();
  const live = canUseAdb();

  const [phonePath, setPhonePath] = useState(PHONE_ROOT);
  const [phoneEntries, setPhoneEntries] = useState<FileEntry[] | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(live);
  const [localPath, setLocalPath] = useState<string | null>(null);
  const [localEntries, setLocalEntries] = useState<FileEntry[] | null>(null);
  const [localParent, setLocalParent] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localLoading, setLocalLoading] = useState(live);
  const [phoneSelected, setPhoneSelected] = useState<Set<string>>(
    () => new Set(live ? [] : ["f7"]),
  );
  const [localSelected, setLocalSelected] = useState<Set<string>>(
    () => new Set(),
  );
  const [activePane, setActivePane] = useState<PaneId>("phone");
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [phoneRevision, setPhoneRevision] = useState(0);
  const [localRevision, setLocalRevision] = useState(0);
  const [dropPane, setDropPane] = useState<PaneId | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<MenuState | null>(null);
  const [folderModal, setFolderModal] = useState<FolderState | null>(null);
  const [folderName, setFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<RenameState | null>(null);
  const [renameName, setRenameName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteState | null>(null);

  const refreshSeen = useRef(refreshKey);
  const phonePaneRef = useRef<HTMLElement | null>(null);
  const phoneCrumbsRef = useRef<HTMLDivElement | null>(null);
  const localCrumbsRef = useRef<HTMLDivElement | null>(null);
  const phonePathRef = useRef(phonePath);
  const localPathRef = useRef(localPath);
  const serialRef = useRef(serial);
  const selectionAnchor = useRef<{ pane: PaneId; id: string } | null>(null);
  phonePathRef.current = phonePath;
  localPathRef.current = localPath;
  serialRef.current = serial;

  useEffect(() => {
    if (!live) return;
    if (!serial) {
      setPhoneEntries(null);
      setPhoneError(null);
      setPhoneLoading(false);
      return;
    }

    let cancelled = false;
    const cacheKey = `${serial}:${phonePath}`;
    const cached = phoneListCache.get(cacheKey);
    setPhoneEntries(cached ?? []);
    setPhoneError(null);
    setPhoneLoading(true);
    listFiles(serial, phonePath)
      .then((files) => {
        if (cancelled) return;
        const entries = remoteFilesToEntries(files);
        phoneListCache.set(cacheKey, entries);
        setPhoneEntries(entries);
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
    const cached = localListCache.get(localPath);
    setLocalEntries(cached ?? []);
    setLocalError(null);
    setLocalLoading(true);
    listLocalFiles(localPath)
      .then((listing) => {
        if (cancelled) return;
        const entries = listing.entries.map((entry) =>
          toLocalEntry(entry, lang),
        );
        localListCache.set(localPath, entries);
        setLocalEntries(entries);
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

  useEffect(() => {
    const element = phoneCrumbsRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [phonePath]);
  useEffect(() => {
    const element = localCrumbsRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [localPath]);

  useEffect(() => {
    if (refreshSeen.current === refreshKey) return;
    refreshSeen.current = refreshKey;
    setPhoneRevision((value) => value + 1);
    setLocalRevision((value) => value + 1);
  }, [refreshKey]);

  const failed = useCallback(
    (error: unknown) => {
      notify(t("files.actionFailed", { reason: String(error) }));
    },
    [notify, t],
  );

  const beginPush = useCallback(
    async (path: string, targetDir: string, deleteSource = false) => {
      if (!live) {
        notify(t("toast.upload"));
        return false;
      }
      if (!serial) {
        notify(t("files.noDevice"));
        return false;
      }
      try {
        const start = await startPush(serial, path, targetDir, deleteSource);
        onAddTransfer(start);
        notify(t("files.uploading", { name: start.name }));
        return true;
      } catch (error) {
        failed(error);
        return false;
      }
    },
    [failed, live, notify, onAddTransfer, serial, t],
  );

  const beginPull = useCallback(
    async (remotePath: string, targetDir?: string, deleteSource = false) => {
      if (!live) {
        notify(t("toast.download"));
        return false;
      }
      if (!serial) {
        notify(t("files.noDevice"));
        return false;
      }
      try {
        const target = targetDir || localPath || (await defaultLocalDir());
        const start = await startPull(serial, remotePath, target, deleteSource);
        onAddTransfer(start);
        notify(t("files.downloading", { name: start.name }));
        return true;
      } catch (error) {
        failed(error);
        return false;
      }
    },
    [failed, live, localPath, notify, onAddTransfer, serial, t],
  );

  const phoneFiles = live ? phoneEntries ?? [] : mockPhoneFiles;
  const localFiles = live ? localEntries ?? [] : mockLocalFiles;
  const selectedIds = activePane === "phone" ? phoneSelected : localSelected;
  const selectedFiles = activePane === "phone" ? phoneFiles : localFiles;
  const selectedEntries = selectedFiles.filter((entry) =>
    selectedIds.has(entry.id),
  );
  const selectedEntry = selectedEntries.length === 1 ? selectedEntries[0] : null;
  const selectedPath = selectedEntry
    ? activePane === "phone"
      ? remoteJoin(phonePath, selectedEntry.name)
      : selectedEntry.path ?? selectedEntry.id
    : null;

  const setPaneSelection = (pane: PaneId, next: Set<string>) => {
    if (pane === "phone") {
      setPhoneSelected(next);
      setLocalSelected(new Set());
    } else {
      setLocalSelected(next);
      setPhoneSelected(new Set());
    }
    if (!next.size) selectionAnchor.current = null;
  };

  const selectEntry = (
    pane: PaneId,
    entry: FileEntry,
    modifiers?: { ctrlKey?: boolean; shiftKey?: boolean },
  ) => {
    setActivePane(pane);
    const current = pane === "phone" ? phoneSelected : localSelected;
    const list = pane === "phone" ? phoneFiles : localFiles;

    if (modifiers?.shiftKey && selectionAnchor.current?.pane === pane) {
      const from = list.findIndex(
        (item) => item.id === selectionAnchor.current!.id,
      );
      const to = list.findIndex((item) => item.id === entry.id);
      if (from >= 0 && to >= 0) {
        const [start, end] = from < to ? [from, to] : [to, from];
        const range = new Set(current);
        for (let index = start; index <= end; index += 1) {
          range.add(list[index].id);
        }
        setPaneSelection(pane, range);
        return;
      }
    }

    if (modifiers?.ctrlKey) {
      const next = new Set(current);
      if (next.has(entry.id)) next.delete(entry.id);
      else next.add(entry.id);
      setPaneSelection(pane, next);
      selectionAnchor.current = { pane, id: entry.id };
      return;
    }

    setPaneSelection(pane, new Set([entry.id]));
    selectionAnchor.current = { pane, id: entry.id };
  };

  const clearSelection = () => {
    setPhoneSelected(new Set());
    setLocalSelected(new Set());
    selectionAnchor.current = null;
  };

  const entryPath = (pane: PaneId, entry: FileEntry) =>
    pane === "phone" ? remoteJoin(phonePath, entry.name) : entry.path ?? entry.id;

  const transferEntries = (pane: PaneId, entries: FileEntry[]) => {
    for (const entry of entries) {
      if (pane === "local") {
        void beginPush(entry.path ?? entry.id, phonePath);
      } else {
        void beginPull(remoteJoin(phonePath, entry.name));
      }
    }
  };

  const openEntry = (pane: PaneId, entry: FileEntry) => {
    if (entry.kind !== "folder") return;
    if (pane === "phone") {
      setPhoneSelected(new Set());
      setPhonePath(remoteJoin(phonePath, entry.name));
    } else {
      setLocalSelected(new Set());
      if (entry.path) setLocalPath(entry.path);
    }
    selectionAnchor.current = null;
  };

  const copyEntries = (
    pane: PaneId,
    entries: FileEntry[],
    mode: "copy" | "cut",
  ) => {
    if (!entries.length) return;
    setClipboard({
      pane,
      mode,
      items: entries.map((entry) => ({
        path: entryPath(pane, entry),
        name: entry.name,
        isDir: entry.kind === "folder",
      })),
    });
    notify(
      entries.length === 1
        ? mode === "copy"
          ? t("files.copied", { name: entries[0].name })
          : t("files.cutDone", { name: entries[0].name })
        : mode === "copy"
          ? t("files.copiedCount", { count: entries.length })
          : t("files.cutCount", { count: entries.length }),
    );
  };

  const pasteTo = async (targetPane: PaneId) => {
    const clip = clipboard;
    if (!clip) return;
    if (!live) {
      notify(t("files.pasted"));
      return;
    }
    if (targetPane === "phone" && !serial) {
      notify(t("files.noDevice"));
      return;
    }

    const targetDir =
      targetPane === "phone"
        ? phonePath
        : localPath || "";

    if (targetPane === "local" && !targetDir) {
      notify(t("files.openFolderFirst"));
      return;
    }

    const move = clip.mode === "cut";

    if (clip.pane === targetPane) {
      const items = clip.items.filter((item) => {
        const parent =
          targetPane === "phone"
            ? remoteParent(item.path)
            : localParentPath(item.path);
        return !(move && parent !== null && samePath(parent, targetDir));
      });
      if (!items.length) return;
      try {
        if (targetPane === "phone") {
          await copyRemote(
            serial!,
            items.map((item) => item.path),
            targetDir,
            move,
          );
          setPhoneRevision((value) => value + 1);
        } else {
          await copyLocal(
            items.map((item) => item.path),
            targetDir,
            move,
          );
          setLocalRevision((value) => value + 1);
        }
        notify(move ? t("files.moved") : t("files.pasted"));
        if (move) setClipboard(null);
      } catch (error) {
        failed(error);
      }
      return;
    }

    let started = 0;
    for (const item of clip.items) {
      const ok =
        targetPane === "phone"
          ? await beginPush(item.path, targetDir, move)
          : await beginPull(item.path, targetDir, move);
      if (ok) started += 1;
    }

    if (started && move) setClipboard(null);
  };

  const dropItem = async (
    item: DragPayload,
    targetPane: PaneId,
    targetDir: string,
    copyOnly: boolean,
  ) => {
    if (!live) return;
    if (!targetDir) {
      notify(t("files.openFolderFirst"));
      return;
    }

    const destination = targetDir.replace(/[\\/]+$/, "");
    const valid = item.items.filter((entry) => {
      const sourcePath = entry.path.replace(/[\\/]+$/, "");
      if (samePath(sourcePath, destination)) return false;
      if (
        entry.isDir &&
        (destination.toLowerCase().startsWith(`${sourcePath.toLowerCase()}/`) ||
          destination
            .toLowerCase()
            .startsWith(`${sourcePath.toLowerCase()}\\`))
      ) {
        return false;
      }
      if (item.pane === targetPane) {
        const parent =
          targetPane === "phone"
            ? remoteParent(entry.path)
            : localParentPath(entry.path);
        if (
          !copyOnly &&
          parent !== null &&
          samePath(parent, targetDir)
        ) {
          return false;
        }
      }
      return true;
    });
    if (!valid.length) return;

    if (item.pane === targetPane) {
      const move = !copyOnly;
      try {
        if (targetPane === "phone") {
          const currentSerial = serialRef.current;
          if (!currentSerial) return;
          await copyRemote(
            currentSerial,
            valid.map((entry) => entry.path),
            targetDir,
            move,
          );
          setPhoneRevision((value) => value + 1);
        } else {
          await copyLocal(
            valid.map((entry) => entry.path),
            targetDir,
            move,
          );
          setLocalRevision((value) => value + 1);
        }
        notify(move ? t("files.moved") : t("files.pasted"));
      } catch (error) {
        failed(error);
      }
      return;
    }

    for (const entry of valid) {
      if (targetPane === "phone") {
        await beginPush(entry.path, targetDir, false);
      } else {
        await beginPull(entry.path, targetDir, false);
      }
    }
  };

  const openRename = (pane: PaneId, entry: FileEntry) => {
    setContextMenu(null);
    setRenameTarget({ pane, entry });
    setRenameName(entry.name);
  };

  const submitRename = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!renameTarget) return;
    const name = renameName.trim();
    if (!name || name === renameTarget.entry.name) {
      setRenameTarget(null);
      return;
    }

    if (!live) {
      setRenameTarget(null);
      notify(t("files.renamed"));
      return;
    }

    try {
      if (renameTarget.pane === "phone") {
        if (!serial) {
          notify(t("files.noDevice"));
          return;
        }
        await renameRemote(
          serial,
          remoteJoin(phonePath, renameTarget.entry.name),
          name,
        );
        setPhoneSelected(new Set([name]));
        setPhoneRevision((value) => value + 1);
      } else {
        const path = renameTarget.entry.path ?? renameTarget.entry.id;
        await renameLocal(path, name);
        const parent = path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1);
        setLocalSelected(new Set([`${parent}${name}`]));
        setLocalRevision((value) => value + 1);
      }
      setRenameTarget(null);
      notify(t("files.renamed"));
    } catch (error) {
      failed(error);
    }
  };

  const openDelete = (pane: PaneId, entries: FileEntry[]) => {
    setContextMenu(null);
    if (!entries.length) return;
    setDeleteTarget({ pane, entries });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    if (!live) {
      setDeleteTarget(null);
      notify(t("files.deleted"));
      return;
    }

    try {
      for (const entry of deleteTarget.entries) {
        if (deleteTarget.pane === "phone") {
          if (!serial) {
            notify(t("files.noDevice"));
            return;
          }
          await deleteRemote(serial, remoteJoin(phonePath, entry.name));
        } else {
          await deleteLocal(entry.path ?? entry.id);
        }
      }
      if (deleteTarget.pane === "phone") {
        setPhoneSelected(new Set());
        setPhoneRevision((value) => value + 1);
      } else {
        setLocalSelected(new Set());
        setLocalRevision((value) => value + 1);
      }
      setDeleteTarget(null);
      notify(t("files.deleted"));
    } catch (error) {
      failed(error);
    }
  };

  const openFolderModal = (pane: PaneId) => {
    if (!live) {
      notify(t("toast.newFolder"));
      return;
    }
    if (pane === "phone" && !serial) {
      notify(t("files.noDevice"));
      return;
    }
    if (pane === "local" && !localPath) {
      notify(t("files.openFolderFirst"));
      return;
    }
    setContextMenu(null);
    setFolderName("");
    setFolderModal({ pane });
  };

  const submitFolder = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!folderModal) return;
    const name = folderName.trim();
    if (!name) return;

    if (!live) {
      setFolderModal(null);
      notify(t("toast.newFolder"));
      return;
    }

    try {
      if (folderModal.pane === "phone") {
        if (!serial) {
          notify(t("files.noDevice"));
          return;
        }
        await createRemoteDir(serial, phonePath, name);
        setPhoneSelected(new Set([name]));
        setPhoneRevision((value) => value + 1);
      } else {
        if (!localPath) {
          notify(t("files.openFolderFirst"));
          return;
        }
        await createLocalDir(localPath, name);
        setLocalSelected(new Set([joinLocal(localPath, name)]));
        setLocalRevision((value) => value + 1);
      }
      setFolderModal(null);
      notify(t("files.folderCreated"));
    } catch (error) {
      failed(error);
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

  const openMenu = (
    event: ReactMouseEvent<HTMLElement>,
    pane: PaneId,
    entry: FileEntry | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setActivePane(pane);
    if (entry) {
      const current = pane === "phone" ? phoneSelected : localSelected;
      if (!current.has(entry.id)) selectEntry(pane, entry);
    } else {
      setPaneSelection(pane, new Set());
    }
    const width = 200;
    const height = entry ? 260 : 150;
    setContextMenu({
      pane,
      entry,
      x: Math.min(event.clientX, window.innerWidth - width - 8),
      y: Math.min(event.clientY, window.innerHeight - height - 8),
    });
  };

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!folderModal && !renameTarget && !deleteTarget) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setFolderModal(null);
      setRenameTarget(null);
      setDeleteTarget(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [folderModal, renameTarget, deleteTarget]);

  useEffect(() => {
    if (!live) return;

    const uploadDropped = async (path: string, targetDir: string) => {
      const currentSerial = serialRef.current;
      if (!currentSerial) return;
      try {
        const start = await startPush(currentSerial, path, targetDir, false);
        onAddTransfer(start);
        notify(t("files.uploading", { name: start.name }));
      } catch (error) {
        notify(t("files.actionFailed", { reason: String(error) }));
      }
    };

    let disposed = false;
    let unlisten: (() => void) | undefined;

    void (async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const appWindow = getCurrentWindow();
      const stop = await appWindow.onDragDropEvent((event: { payload: DragDropEvent }) => {
        const payload = event.payload;

        if (payload.type === "leave") {
          setDropPane(null);
          setDropTarget(null);
          return;
        }

        const position = payload.position;
        const scale = window.devicePixelRatio || 1;
        const x = position.x / scale;
        const y = position.y / scale;
        const rect = phonePaneRef.current?.getBoundingClientRect();
        const inside =
          !!rect &&
          x >= rect.left &&
          x <= rect.right &&
          y >= rect.top &&
          y <= rect.bottom;

        if (payload.type === "enter" || payload.type === "over") {
          if (inside) {
            setDropPane("phone");
            const row = document
              .elementFromPoint(x, y)
              ?.closest<HTMLElement>("[data-file-row]");
            setDropTarget(
              row?.dataset.dir === "true" && row.dataset.path
                ? row.dataset.path
                : "phone",
            );
          } else {
            setDropPane(null);
            setDropTarget(null);
          }
          return;
        }

        setDropPane(null);
        setDropTarget(null);
        if (payload.type !== "drop" || !inside) return;

        const row = document
          .elementFromPoint(x, y)
          ?.closest<HTMLElement>("[data-file-row]");
        const targetDir =
          row?.dataset.dir === "true" && row.dataset.path
            ? row.dataset.path
            : phonePathRef.current;

        for (const path of payload.paths) {
          void uploadDropped(path, targetDir);
        }
      });

      if (disposed) {
        stop();
      } else {
        unlisten = stop;
      }
    })();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [live, notify, onAddTransfer, t]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (folderModal || renameTarget || deleteTarget || contextMenu) return;

      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setPaneSelection(
          activePane,
          new Set(selectedFiles.map((entry) => entry.id)),
        );
        return;
      }
      if (mod && event.key.toLowerCase() === "c" && selectedEntries.length) {
        event.preventDefault();
        copyEntries(activePane, selectedEntries, "copy");
        return;
      }
      if (mod && event.key.toLowerCase() === "x" && selectedEntries.length) {
        event.preventDefault();
        copyEntries(activePane, selectedEntries, "cut");
        return;
      }
      if (mod && event.key.toLowerCase() === "v") {
        event.preventDefault();
        void pasteTo(activePane);
        return;
      }
      if (event.key === "F2" && selectedEntry) {
        event.preventDefault();
        openRename(activePane, selectedEntry);
        return;
      }
      if (event.key === "Delete" && selectedEntries.length) {
        event.preventDefault();
        openDelete(activePane, selectedEntries);
        return;
      }
      if (event.key === "Escape") {
        clearSelection();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handlePaneDragOver = (
    pane: PaneId,
    event: ReactDragEvent<HTMLElement>,
  ) => {
    if (!event.dataTransfer.types.includes("application/x-vc-file")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const row = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-file-row]",
    );
    setDropPane(pane);
    setDropTarget(
      row?.dataset.dir === "true" && row.dataset.path
        ? row.dataset.path
        : pane,
    );
  };

  const handlePaneDragLeave = (
    event: ReactDragEvent<HTMLElement>,
  ) => {
    if (
      event.relatedTarget &&
      event.currentTarget.contains(event.relatedTarget as Node)
    ) {
      return;
    }
    setDropPane(null);
    setDropTarget(null);
  };

  const handlePaneDrop = (
    pane: PaneId,
    event: ReactDragEvent<HTMLElement>,
  ) => {
    event.preventDefault();
    const raw = event.dataTransfer.getData("application/x-vc-file");
    setDropPane(null);
    setDropTarget(null);
    if (!raw) return;

    let item: DragPayload;
    try {
      item = JSON.parse(raw) as DragPayload;
    } catch {
      return;
    }

    const row = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-file-row]",
    );
    const targetDir =
      row?.dataset.dir === "true" && row.dataset.path
        ? row.dataset.path
        : pane === "phone"
          ? phonePath
          : localPath ?? "";

    void dropItem(item, pane, targetDir, event.ctrlKey);
  };

  const dragStart = (
    pane: PaneId,
    entry: FileEntry,
    event: ReactDragEvent<HTMLDivElement>,
  ) => {
    const current = pane === "phone" ? phoneSelected : localSelected;
    const list = pane === "phone" ? phoneFiles : localFiles;
    if (!current.has(entry.id)) {
      selectEntry(pane, entry);
    }
    const source =
      current.has(entry.id) && current.size > 1
        ? list.filter((item) => current.has(item.id))
        : [entry];
    const payload: DragPayload = {
      pane,
      items: source.map((item) => ({
        path: entryPath(pane, item),
        name: item.name,
        isDir: item.kind === "folder",
      })),
    };
    event.dataTransfer.setData(
      "application/x-vc-file",
      JSON.stringify(payload),
    );
    event.dataTransfer.effectAllowed = "copyMove";
  };

  const dropDir = (pane: PaneId) => {
    if (dropPane !== pane) return null;
    if (dropTarget && dropTarget !== "phone" && dropTarget !== "local") {
      return dropTarget;
    }
    if (pane === "phone") return phonePath;
    return localPath || "";
  };

  const phoneCrumbsList = live ? phoneCrumbs(phonePath) : [];
  const localCrumbsList = live ? localCrumbs(localPath ?? "") : [];
  const localCrumb = live
    ? localPath === null
      ? t("files.loading")
      : localPath || t("files.thisComputer")
    : t("files.localPath");

  const menuEntries =
    contextMenu && contextMenu.entry
      ? activePane === contextMenu.pane &&
        selectedIds.has(contextMenu.entry.id)
        ? selectedEntries
        : [contextMenu.entry]
      : [];

  return (
    <div className="page files-page">
      <PageBar
        title={t("nav.files")}
        meta={
          storageTotal > 0
            ? `${storageFree} GB ${t("files.free")} · ${storageTotal} GB`
            : t("files.storageUnknown")
        }
        actions={
          selectedEntries.length ? (
            <>
              <span
                className={`selection-chip ${
                  selectedEntries.length > 1 ? "is-multi" : ""
                }`}
                title={selectedPath ?? undefined}
              >
                <span className="selection-chip-icon">
                  {selectedEntries.length > 1 ? (
                    selectedEntries.filter((entry) => entry.kind === "folder")
                      .length === selectedEntries.length ? (
                      <Folder size={16} />
                    ) : (
                      <Package size={16} />
                    )
                  ) : (
                    <FileKindIcon kind={selectedEntries[0].kind} />
                  )}
                </span>
                <span className="selection-chip-name">
                  {selectedEntries.length > 1
                    ? t("files.selectedCount", {
                        count: selectedEntries.length,
                      })
                    : selectedEntries[0].name}
                </span>
              </span>
              <button
                className="btn primary"
                onClick={() => transferEntries(activePane, selectedEntries)}
              >
                {activePane === "phone" ? (
                  <ArrowDownToLine size={14} />
                ) : (
                  <ArrowUpFromLine size={14} />
                )}
                {activePane === "phone"
                  ? t("files.download")
                  : t("files.upload")}
              </button>
              <button
                className="icon-button"
                onClick={() => copyEntries(activePane, selectedEntries, "copy")}
                title={t("files.copy")}
                aria-label={t("files.copy")}
              >
                <Copy size={14} />
              </button>
              <button
                className="icon-button"
                onClick={() => copyEntries(activePane, selectedEntries, "cut")}
                title={t("files.cut")}
                aria-label={t("files.cut")}
              >
                <Scissors size={14} />
              </button>
              <button
                className="icon-button"
                disabled={!clipboard}
                onClick={() => void pasteTo(activePane)}
                title={t("files.paste")}
                aria-label={t("files.paste")}
              >
                <ClipboardPaste size={14} />
              </button>
              <span className="toolbar-sep" />
              <button
                className="icon-button"
                disabled={selectedEntries.length !== 1}
                onClick={() => openRename(activePane, selectedEntries[0])}
                title={
                  selectedEntries.length === 1
                    ? t("files.rename")
                    : t("files.renameSingle")
                }
                aria-label={t("files.rename")}
              >
                <Pencil size={14} />
              </button>
              <button
                className="icon-button is-danger"
                onClick={() => openDelete(activePane, selectedEntries)}
                title={t("files.delete")}
                aria-label={t("files.delete")}
              >
                <Trash2 size={14} />
              </button>
              <button
                className="icon-button"
                onClick={clearSelection}
                title={t("common.close")}
                aria-label={t("common.close")}
              >
                <X size={14} />
              </button>
            </>
          ) : (
            <>
              <button
                className="btn ghost"
                onClick={() => openFolderModal(activePane)}
              >
                <FolderPlus size={14} />
                {t("files.newFolder")}
              </button>
              <button
                className="btn ghost"
                disabled={!clipboard}
                onClick={() => void pasteTo(activePane)}
              >
                <ClipboardPaste size={14} />
                {t("files.paste")}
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
          )
        }
      />

      {phoneError ? <div className="inline-alert">{phoneError}</div> : null}
      {localError ? <div className="inline-alert">{localError}</div> : null}

      <div className="files-layout">
        <section
          ref={phonePaneRef}
          className={`panel file-pane ${
            activePane === "phone" ? "is-active" : ""
          } ${dropPane === "phone" ? "is-drop-target" : ""}`}
          onMouseDown={(event) => {
            if (activePane !== "phone") {
              setPaneSelection("phone", phoneSelected);
            }
            setActivePane("phone");
            if (
              !(event.target as HTMLElement).closest("[data-file-row]")
            ) {
              clearSelection();
            }
          }}
          onContextMenu={(event) => openMenu(event, "phone", null)}
          onDragOver={(event) => handlePaneDragOver("phone", event)}
          onDragLeave={handlePaneDragLeave}
          onDrop={(event) => handlePaneDrop("phone", event)}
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
              disabled={!live || remoteParent(phonePath) === null}
              onClick={() => {
                const parent = remoteParent(phonePath);
                if (parent) {
                  setPhoneSelected(new Set());
                  setPhonePath(parent);
                }
              }}
              aria-label={t("files.back")}
              title={t("files.back")}
            >
              <ChevronLeft size={14} />
            </button>
            <div className="crumbs" ref={phoneCrumbsRef}>
              {phoneCrumbsList.map((crumb, index) => (
                <Fragment key={crumb.path}>
                  {index > 0 ? (
                    <span className="crumb-sep">›</span>
                  ) : null}
                  <button
                    className={`crumb ${
                      index === phoneCrumbsList.length - 1
                        ? "is-current"
                        : ""
                    }`}
                    onClick={() => {
                      setPhoneSelected(new Set());
                      setPhonePath(crumb.path);
                    }}
                    title={crumb.path}
                  >
                    {crumb.label}
                  </button>
                </Fragment>
              ))}
              {!live ? (
                <span className="path-crumb">{t("files.phonePath")}</span>
              ) : null}
            </div>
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
            {phoneFiles.map((entry) => {
              const fullPath = remoteJoin(phonePath, entry.name);
              return (
                <FileRow
                  key={entry.id}
                  entry={entry}
                  pane="phone"
                  fullPath={fullPath}
                  selected={phoneSelected.has(entry.id)}
                  dropTarget={dropTarget === fullPath}
                  onSelect={(event) => selectEntry("phone", entry, event)}
                  onAction={() => {
                    if (entry.kind === "folder") {
                      openEntry("phone", entry);
                    } else {
                      void beginPull(fullPath);
                    }
                  }}
                  onContextMenu={(event) => openMenu(event, "phone", entry)}
                  onDragStart={(event) => dragStart("phone", entry, event)}
                  actionLabel={
                    entry.kind === "folder"
                      ? t("files.open")
                      : t("files.download")
                  }
                  actionKind={entry.kind === "folder" ? "open" : "download"}
                />
              );
            })}
          </div>
          <div className="pane-foot">
            <span>
              {phoneFiles.length} {t("files.items")}
            </span>
            <span className="mono">
              {live && phoneLoading ? (
                <>
                  <Loader2 size={10} className="mirror-spinner" />
                  {t("files.remoteHint")}
                </>
              ) : (
                t("files.remoteHint")
              )}
            </span>
          </div>
          {dropPane === "phone" ? (
            <div className="drop-overlay">
              <Upload size={22} />
              <strong>{t("files.dropHere")}</strong>
              <span className="mono">{dropDir("phone") ?? phonePath}</span>
            </div>
          ) : null}
        </section>

        <section
          className={`panel file-pane ${
            activePane === "local" ? "is-active" : ""
          } ${dropPane === "local" ? "is-drop-target" : ""}`}
          onMouseDown={(event) => {
            if (activePane !== "local") {
              setPaneSelection("local", localSelected);
            }
            setActivePane("local");
            if (
              !(event.target as HTMLElement).closest("[data-file-row]")
            ) {
              clearSelection();
            }
          }}
          onContextMenu={(event) => openMenu(event, "local", null)}
          onDragOver={(event) => handlePaneDragOver("local", event)}
          onDragLeave={handlePaneDragLeave}
          onDrop={(event) => handlePaneDrop("local", event)}
        >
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
                setLocalSelected(new Set());
                setLocalPath(localParent ?? "");
              }}
              aria-label={t("files.back")}
              title={t("files.back")}
            >
              <ChevronLeft size={14} />
            </button>
            <div className="crumbs" ref={localCrumbsRef}>
              {live ? (
                <>
                  <button
                    className={`crumb ${
                      localPath === "" ? "is-current" : ""
                    }`}
                    onClick={() => {
                      setLocalSelected(new Set());
                      setLocalPath("");
                    }}
                  >
                    {t("files.thisComputer")}
                  </button>
                  {localCrumbsList.map((crumb, index) => (
                    <Fragment key={crumb.path}>
                      <span className="crumb-sep">›</span>
                      <button
                        className={`crumb ${
                          index === localCrumbsList.length - 1
                            ? "is-current"
                            : ""
                        }`}
                        onClick={() => {
                          setLocalSelected(new Set());
                          setLocalPath(crumb.path);
                        }}
                        title={crumb.path}
                      >
                        {crumb.label}
                      </button>
                    </Fragment>
                  ))}
                </>
              ) : (
                <span className="path-crumb">{localCrumb}</span>
              )}
            </div>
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
                pane="local"
                fullPath={entry.path ?? entry.id}
                selected={localSelected.has(entry.id)}
                dropTarget={dropTarget === (entry.path ?? entry.id)}
                onSelect={(event) => selectEntry("local", entry, event)}
                onAction={() => {
                  if (entry.kind === "folder") {
                    openEntry("local", entry);
                  } else {
                    void beginPush(entry.path ?? entry.id, phonePath);
                  }
                }}
                onContextMenu={(event) => openMenu(event, "local", entry)}
                onDragStart={(event) => dragStart("local", entry, event)}
                actionLabel={
                  entry.kind === "folder"
                    ? t("files.open")
                    : t("files.upload")
                }
                actionKind={entry.kind === "folder" ? "open" : "upload"}
              />
            ))}
          </div>
          <div className="pane-foot">
            <span>
              {localFiles.length} {t("files.items")}
            </span>
            <span className="mono">
              {live && localLoading ? (
                <>
                  <Loader2 size={10} className="mirror-spinner" />
                  {t("files.localHint")}
                </>
              ) : (
                t("files.localHint")
              )}
            </span>
          </div>
          {dropPane === "local" ? (
            <div className="drop-overlay">
              <ArrowDownToLine size={22} />
              <strong>{t("files.dropHere")}</strong>
              <span className="mono">{dropDir("local") ?? localPath ?? ""}</span>
            </div>
          ) : null}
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
                          : transfer.state === "cancelled"
                            ? t("files.cancelled")
                            : `${transfer.progress}%`}
                    </span>
                  </span>
                  <span className="transfer-progress">
                    <span
                      className={`transfer-bar ${
                        transfer.state === "done" ? "is-done" : ""
                      } ${transfer.state === "error" ? "is-error" : ""} ${
                        transfer.state === "cancelled" ? "is-cancelled" : ""
                      }`}
                      style={{ "--p": `${progress}%` } as CSSProperties}
                    >
                      <span />
                    </span>
                  </span>
                  <span className="transfer-actions">
                    {transfer.state === "active" ? (
                      <button
                        className="icon-button tiny"
                        aria-label={t("files.cancel")}
                        title={t("files.cancel")}
                        onClick={() => onCancelTransfer(transfer.id)}
                      >
                        <X size={12} />
                      </button>
                    ) : transfer.state === "done" ? (
                      <Check size={14} className="accent" />
                    ) : transfer.state === "error" ? (
                      <AlertCircle size={14} color="var(--danger)" />
                    ) : transfer.state === "cancelled" ? (
                      <X size={14} className="subtle" />
                    ) : null}
                    <button
                      className="icon-button tiny"
                      aria-label={t("files.remove")}
                      title={t("files.remove")}
                      onClick={() => onRemoveTransfer(transfer.id)}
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

      {contextMenu
        ? createPortal(
        <div
          className="file-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {contextMenu.entry ? (
            <>
              {contextMenu.entry.kind === "folder" ? (
                <button
                  className="file-menu-item"
                  onClick={() => {
                    openEntry(contextMenu.pane, contextMenu.entry!);
                    setContextMenu(null);
                  }}
                >
                  <FolderOpen size={13} />
                  {t("files.open")}
                </button>
              ) : null}
              <button
                className="file-menu-item"
                onClick={() => {
                  transferEntries(contextMenu.pane, menuEntries);
                  setContextMenu(null);
                }}
              >
                {contextMenu.pane === "phone" ? (
                  <ArrowDownToLine size={13} />
                ) : (
                  <ArrowUpFromLine size={13} />
                )}
                {contextMenu.pane === "phone"
                  ? t("files.downloadToComputer")
                  : t("files.uploadToPhone")}
                {menuEntries.length > 1
                  ? ` (${menuEntries.length})`
                  : ""}
              </button>
              <div className="file-menu-sep" />
              {menuEntries.length === 1 ? (
                <button
                  className="file-menu-item"
                  onClick={() =>
                    openRename(contextMenu.pane, contextMenu.entry!)
                  }
                >
                  <Pencil size={13} />
                  {t("files.rename")}
                </button>
              ) : null}
              <button
                className="file-menu-item"
                onClick={() => {
                  copyEntries(contextMenu.pane, menuEntries, "copy");
                  setContextMenu(null);
                }}
              >
                <Copy size={13} />
                {t("files.copy")}
              </button>
              <button
                className="file-menu-item"
                onClick={() => {
                  copyEntries(contextMenu.pane, menuEntries, "cut");
                  setContextMenu(null);
                }}
              >
                <Scissors size={13} />
                {t("files.cut")}
              </button>
              <div className="file-menu-sep" />
              <button
                className="file-menu-item is-danger"
                onClick={() => openDelete(contextMenu.pane, menuEntries)}
              >
                <Trash2 size={13} />
                {t("files.delete")}
              </button>
            </>
          ) : (
            <>
              <button
                className="file-menu-item"
                onClick={() => openFolderModal(contextMenu.pane)}
              >
                <FolderPlus size={13} />
                {t("files.newFolder")}
              </button>
              <button
                className="file-menu-item"
                disabled={!clipboard}
                onClick={() => {
                  void pasteTo(contextMenu.pane);
                  setContextMenu(null);
                }}
              >
                <ClipboardPaste size={13} />
                {t("files.paste")}
              </button>
              <div className="file-menu-sep" />
              <button
                className="file-menu-item"
                onClick={() => {
                  refresh();
                  setContextMenu(null);
                }}
              >
                <RefreshCw size={13} />
                {t("common.refresh")}
              </button>
            </>
          )}
        </div>,
        document.body,
      )
        : null}

      {folderModal
        ? createPortal(
        <div
          className="folder-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFolderModal(null);
          }}
        >
          <form
            className="folder-modal"
            onSubmit={(event) => void submitFolder(event)}
          >
            <h3>{t("files.newFolder")}</h3>
            <p className="file-modal-target mono">
              {folderModal.pane === "phone" ? phonePath : localPath}
            </p>
            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder={t("files.folderName")}
              aria-label={t("files.folderName")}
              onKeyDown={(event) => {
                if (event.key === "Escape") setFolderModal(null);
              }}
            />
            <div className="folder-modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setFolderModal(null)}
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
        </div>,
        document.body,
      )
        : null}

      {renameTarget
        ? createPortal(
        <div
          className="folder-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRenameTarget(null);
          }}
        >
          <form
            className="folder-modal"
            onSubmit={(event) => void submitRename(event)}
          >
            <h3>{t("files.rename")}</h3>
            <p className="file-modal-target mono">
              {renameTarget.pane === "phone"
                ? remoteJoin(phonePath, renameTarget.entry.name)
                : renameTarget.entry.path}
            </p>
            <input
              autoFocus
              value={renameName}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setRenameName(event.target.value)}
              aria-label={t("files.rename")}
              onKeyDown={(event) => {
                if (event.key === "Escape") setRenameTarget(null);
              }}
            />
            <div className="folder-modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setRenameTarget(null)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={!renameName.trim()}
              >
                {t("common.save")}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )
        : null}

      {deleteTarget
        ? createPortal(
        <div
          className="folder-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteTarget(null);
          }}
        >
          <div className="folder-modal">
            <h3>{t("files.delete")}</h3>
            <p>
              {deleteTarget.entries.length === 1
                ? t("files.deleteConfirm", {
                    name: deleteTarget.entries[0].name,
                  })
                : t("files.deleteConfirmCount", {
                    count: deleteTarget.entries.length,
                  })}
            </p>
            <p className="file-modal-warn">
              {deleteTarget.entries.some((entry) => entry.kind === "folder")
                ? t("files.deleteFolderWarn")
                : t("files.deleteWarn")}
            </p>
            <div className="folder-modal-actions">
              <button
                className="btn ghost"
                onClick={() => setDeleteTarget(null)}
              >
                {t("common.cancel")}
              </button>
              <button className="btn danger" onClick={() => void confirmDelete()}>
                <Trash2 size={13} />
                {t("files.delete")}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}
    </div>
  );
}
