import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  device,
  transfers as seedTransfers,
  verificationCode,
} from "./mock/data";
import { useI18n } from "./i18n";
import { useTheme } from "./hooks/useTheme";
import {
  extractCode,
  formatBytes,
  getDeviceInfo,
  listDevices,
  querySms,
  senderName,
  toDevice,
  type SmsEvent,
  type SmsRow,
} from "./lib/adb";
import {
  cancelTransfer,
  type FileTransferEvent,
  type TransferStart,
} from "./lib/files";
import {
  autoConnectEnabled,
  clipboardSyncEnabled,
  closeToTrayEnabled,
  reconnectEnabled,
  setWifiAddress,
  wifiAddress,
} from "./lib/appSettings";
import {
  rememberSmsSeen,
  smsNotifyEnabled,
  smsPreviewEnabled,
  smsSince,
} from "./lib/sms";
import { isTauri } from "./lib/tauri";
import { connectWifi, discoverWifiServices } from "./lib/wifi";
import { startClipboardSync, stopClipboardSync } from "./lib/clipboard";
import type {
  Device,
  PageId,
  SmsNoticeData,
  Transfer,
  VerificationCode,
} from "./types";
import { TopBar } from "./components/TopBar";
import { Overview } from "./pages/Overview";
import { Mirror } from "./pages/Mirror";
import { Files } from "./pages/Files";
import { Messages } from "./pages/Messages";
import { Settings } from "./pages/Settings";
import { Toast } from "./components/Toast";
import { SmsNotice } from "./components/SmsNotice";

const CODE_SEED_WINDOW_MS = 60 * 60 * 1000;

function formatFailure(error: unknown) {
  const text = String(error).replace(/\s+/g, " ").trim();
  if (!text) return "unknown error";
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

export default function App() {
  const { t, lang } = useI18n();
  const { theme, setTheme, resolved } = useTheme();
  const [page, setPage] = useState<PageId>("overview");
  const [connected, setConnected] = useState(() => !isTauri());
  const [serial, setSerial] = useState<string | null>(null);
  const [liveDevice, setLiveDevice] = useState<Device | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [smsNotice, setSmsNotice] = useState<SmsNoticeData | null>(null);
  const [smsVersion, setSmsVersion] = useState(0);
  const [smsFocus, setSmsFocus] = useState<string | null>(null);
  const [latestCode, setLatestCode] = useState<VerificationCode | null>(() =>
    isTauri() ? null : verificationCode,
  );
  const [transfers, setTransfers] = useState<Transfer[]>(() =>
    isTauri() ? [] : seedTransfers,
  );
  const [fileRevision, setFileRevision] = useState(0);
  const [clipboardSync, setClipboardSync] = useState(clipboardSyncEnabled);
  const toastTimer = useRef<number | undefined>(undefined);
  const smsNoticeTimer = useRef<number | undefined>(undefined);
  const latestCodeRef = useRef<VerificationCode | null>(null);
  const codeSeedRef = useRef<string | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const pausedRef = useRef(false);
  const scanningRef = useRef(false);
  const connectedRef = useRef(connected);
  const serialRef = useRef(serial);
  const pageRef = useRef(page);
  const everConnectedRef = useRef(false);
  const lastWifiAttemptRef = useRef(0);
  const lastFailureRef = useRef<string | null>(null);
  connectedRef.current = connected;
  serialRef.current = serial;
  pageRef.current = page;

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [page]);

  useEffect(() => {
    if (page === "messages") setUnreadCount(0);
  }, [page]);

  useEffect(() => {
    if (connected) return;
    latestCodeRef.current = null;
    setLatestCode(null);
  }, [connected]);

  useEffect(() => {
    if (
      !connected &&
      (page === "mirror" || page === "files" || page === "messages")
    ) {
      setPage("overview");
    }
  }, [connected, page]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const navigate = useCallback((next: PageId) => {
    if (isTauri() && pageRef.current === "mirror" && next !== "mirror") {
      void invoke("hide_mirror")
        .catch(() => {})
        .finally(() => setPage(next));
    } else {
      setPage(next);
    }
  }, []);

  const addTransfer = useCallback((start: TransferStart) => {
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

  const removeTransfer = useCallback((id: string) => {
    setTransfers((current) => current.filter((item) => item.id !== id));
  }, []);

  const cancelTransferItem = useCallback(
    (id: string) => {
      if (!isTauri()) {
        setTransfers((current) => current.filter((item) => item.id !== id));
        return;
      }
      void cancelTransfer(id).catch((error) => {
        notify(t("files.actionFailed", { reason: String(error) }));
      });
    },
    [notify, t],
  );

  const showSmsNotice = useCallback(
    (rows: SmsRow[], count: number) => {
      const newest = rows[0];
      if (!newest) return;

      const preview = smsPreviewEnabled();
      const time = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(newest.date));

      setSmsNotice({
        id: newest.id,
        sender: preview ? senderName(newest.address) : t("sms.newMessage"),
        address: newest.address,
        body: preview ? newest.body : t("sms.hiddenBody"),
        code: preview ? extractCode(newest.body) : undefined,
        time,
        count,
      });

      window.clearTimeout(smsNoticeTimer.current);
      smsNoticeTimer.current = window.setTimeout(() => setSmsNotice(null), 12000);
    },
    [lang, t],
  );

  const applySmsCode = useCallback(
    (row: SmsRow) => {
      const code = extractCode(row.body);
      if (!code) return;

      const current = latestCodeRef.current;
      if (current?.date && current.date > row.date) return;

      const time =
        Date.now() - row.date < 60_000
          ? t("overview.justNow")
          : new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }).format(new Date(row.date));

      const next: VerificationCode = {
        code,
        sender: senderName(row.address),
        address: row.address,
        time,
        threadId: row.address,
        date: row.date,
      };

      latestCodeRef.current = next;
      setLatestCode(next);
    },
    [lang, t],
  );

  const applySmsCodeRef = useRef(applySmsCode);
  applySmsCodeRef.current = applySmsCode;

  const openMessages = useCallback(
    (address?: string | null) => {
      setSmsFocus(address || null);
      navigate("messages");
      setSmsNotice(null);
    },
    [navigate],
  );

  const openSmsNotice = useCallback(() => {
    openMessages(smsNotice?.address ?? null);
  }, [openMessages, smsNotice]);

  const copySmsCode = useCallback(async () => {
    const code = smsNotice?.code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {}
    notify(t("messages.copied"));
  }, [notify, smsNotice, t]);

  const updateSmsWatch = useCallback(() => {
    if (!isTauri()) return;
    void invoke("update_sms_watch", {
      notify: smsNotifyEnabled(),
      preview: smsPreviewEnabled(),
      lang,
    }).catch(() => {});
  }, [lang]);

  const demoSms = useCallback(() => {
    const now = Date.now();
    const body = t("sms.testBody");
    const row: SmsRow = {
      id: `demo-${now}`,
      address: "95555",
      body,
      date: now,
      read: false,
      direction: "in",
    };
    showSmsNotice([row], 1);
    if (isTauri()) {
      void invoke("show_sms_notification", {
        title: t("sms.testSender"),
        body,
      }).catch(() => {});
    }
  }, [showSmsNotice, t]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;

    const smsListener = listen<SmsEvent>("sms-received", (event) => {
      if (disposed) return;
      const payload = event.payload;
      if (!payload?.rows?.length) return;
      const count = payload.count || payload.rows.length;
      setSmsVersion((value) => value + 1);
      rememberSmsSeen(payload.rows[0].date);
      if (pageRef.current !== "messages") {
        setUnreadCount((value) => value + count);
      }
      const codeRow = payload.rows.find((row) => extractCode(row.body));
      if (codeRow) applySmsCode(codeRow);
      if (!smsNotifyEnabled()) return;
      showSmsNotice(payload.rows, count);
    });

    return () => {
      disposed = true;
      void smsListener.then((dispose) => dispose());
    };
  }, [applySmsCode, showSmsNotice]);

  useEffect(() => {
    if (!isTauri()) return;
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
        setFileRevision((value) => value + 1);
        notify(
          payload.direction === "up"
            ? t("files.uploadDone", { name: payload.name })
            : t("files.downloadDone", { name: payload.name }),
        );
      } else if (payload.state === "error") {
        setFileRevision((value) => value + 1);
        notify(
          t("files.transferFailed", {
            reason: payload.error ?? t("files.failed"),
          }),
        );
      } else if (payload.state === "cancelled") {
        setFileRevision((value) => value + 1);
      }
    });

    return () => {
      disposed = true;
      void unlisten.then((dispose) => dispose());
    };
  }, [notify, t]);

  useEffect(() => {
    if (!isTauri()) return;
    if (!serial) {
      void invoke("stop_sms_watch").catch(() => {});
      setUnreadCount(0);
      return;
    }

    void invoke("start_sms_watch", {
      serial,
      since: smsSince(),
      notify: smsNotifyEnabled(),
      preview: smsPreviewEnabled(),
      lang,
    }).catch(() => {});

    return () => {
      void invoke("stop_sms_watch").catch(() => {});
    };
  }, [serial, lang]);

  useEffect(() => {
    if (!isTauri() || !serial) return;
    if (codeSeedRef.current === serial) return;
    codeSeedRef.current = serial;

    let cancelled = false;
    void querySms(serial)
      .then((rows) => {
        if (cancelled) return;
        const cutoff = Date.now() - CODE_SEED_WINDOW_MS;
        const row = rows.find(
          (item) =>
            item.direction === "in" &&
            item.date >= cutoff &&
            Boolean(extractCode(item.body)),
        );
        if (row) applySmsCodeRef.current(row);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (codeSeedRef.current === serial) {
        codeSeedRef.current = null;
      }
    };
  }, [serial]);

  useEffect(() => {
    return () => window.clearTimeout(smsNoticeTimer.current);
  }, []);

  const failConnection = useCallback(
    (error: unknown) => {
      if (pausedRef.current) return;
      setConnected(false);
      connectedRef.current = false;
      setSerial(null);
      serialRef.current = null;
      setLiveDevice(null);
      setPage("overview");
      setUnreadCount(0);

      const reason = formatFailure(error);
      if (lastFailureRef.current !== reason) {
        lastFailureRef.current = reason;
        notify(t("toast.connectFailedDetail", { reason }));
      }
    },
    [notify, t],
  );

  const scan = useCallback(
    async (manual = false, force = false) => {
      if (!isTauri()) {
        setConnected(true);
        return;
      }
      if (pausedRef.current || scanningRef.current) return;

      scanningRef.current = true;
      try {
        const allowed =
          manual ||
          (everConnectedRef.current
            ? reconnectEnabled()
            : autoConnectEnabled());

        let devices = await listDevices();
        if (pausedRef.current) return;

        let active = devices.find((item) => item.state === "device");
        if (!active && allowed) {
          const saved = wifiAddress();
          if (saved && Date.now() - lastWifiAttemptRef.current > 15000) {
            lastWifiAttemptRef.current = Date.now();
            try {
              await connectWifi(saved);
            } catch {
              try {
                const services = await discoverWifiServices();
                const host = saved.split(":")[0];
                const match = services.find(
                  (service) =>
                    service.service === "connect" &&
                    service.address.split(":")[0] === host,
                );
                if (match) {
                  await connectWifi(match.address);
                  setWifiAddress(match.address);
                }
              } catch {
                // The saved address may be stale; keep scanning for USB devices.
              }
            }
            if (pausedRef.current) return;
            devices = await listDevices();
            active = devices.find((item) => item.state === "device");
          }
        }

        if (!active) {
          setUnreadCount(0);
          if (connectedRef.current) {
            setConnected(false);
            connectedRef.current = false;
            setSerial(null);
            serialRef.current = null;
            setLiveDevice(null);
            setPage("overview");
          } else {
            setSerial(null);
            serialRef.current = null;
            setLiveDevice(null);
            setConnected(false);
          }

          const pending = devices.find(
            (item) =>
              item.state === "unauthorized" || item.state === "offline",
          );
          if (pending) {
            const reason = t("toast.unauthorized");
            if (lastFailureRef.current !== reason) {
              lastFailureRef.current = reason;
              notify(t("toast.connectFailedDetail", { reason }));
            }
          } else if (manual) {
            const reason = t("toast.noDevice");
            if (lastFailureRef.current !== reason) {
              lastFailureRef.current = reason;
              notify(t("toast.connectFailedDetail", { reason }));
            }
          } else {
            lastFailureRef.current = null;
          }
          return;
        }

        if (
          connectedRef.current &&
          serialRef.current === active.serial &&
          !force
        ) {
          return;
        }

        if (!allowed) return;

        const refreshing =
          connectedRef.current && serialRef.current === active.serial;
        const info = await getDeviceInfo(active.serial);
        if (pausedRef.current) return;

        const nextDevice = toDevice(info);
        setSerial(active.serial);
        serialRef.current = active.serial;
        setLiveDevice(nextDevice);
        setConnected(true);
        connectedRef.current = true;
        everConnectedRef.current = true;
        lastFailureRef.current = null;
        notify(
          refreshing && force
            ? t("toast.refreshed")
            : t("toast.connectSuccess"),
        );
      } catch (error) {
        failConnection(error);
      } finally {
        scanningRef.current = false;
      }
    },
    [failConnection, notify, t],
  );

  const handleWifiConnected = useCallback(() => {
    pausedRef.current = false;
    lastFailureRef.current = null;
    lastWifiAttemptRef.current = 0;
    void scan(true, true);
  }, [scan]);

  useEffect(() => {
    if (!isTauri()) {
      setConnected(true);
      return;
    }

    void scan();
    const timer = window.setInterval(() => {
      void scan();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [scan]);

  useEffect(() => {
    document.documentElement.dataset.motion =
      localStorage.getItem("vc-motion") === "reduce" ? "reduce" : "full";
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke("set_close_to_tray", {
      enabled: closeToTrayEnabled(),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    if (!serial || !clipboardSync) {
      void stopClipboardSync().catch(() => {});
      return;
    }
    void startClipboardSync(serial).catch((error) => {
      notify(
        t("settings.clipboard.startFailed", { reason: String(error) }),
      );
    });
  }, [serial, clipboardSync, notify, t]);

  const refreshClipboardSync = useCallback(() => {
    setClipboardSync(clipboardSyncEnabled());
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key >= "1" && event.key <= "5") {
        event.preventDefault();
        const pages: PageId[] = [
          "overview",
          "mirror",
          "files",
          "messages",
          "settings",
        ];
        navigate(pages[Number(event.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  const toggleTheme = () => {
    setTheme(resolved === "dark" ? "light" : "dark");
  };

  const connect = () => {
    pausedRef.current = false;
    lastFailureRef.current = null;
    lastWifiAttemptRef.current = 0;
    void scan(true, true);
  };
  const disconnect = () => {
    pausedRef.current = true;
    lastFailureRef.current = null;
    setConnected(false);
    connectedRef.current = false;
    setSerial(null);
    serialRef.current = null;
    setLiveDevice(null);
    setPage("overview");
    setUnreadCount(0);
  };

  const clearSmsFocus = useCallback(() => setSmsFocus(null), []);

  const currentDevice = liveDevice ?? device;

  return (
    <div className="app-shell">
      <TopBar
        page={page}
        onNavigate={navigate}
        device={{ ...currentDevice, connected }}
        unread={unreadCount}
        theme={theme}
        resolved={resolved}
        onToggleTheme={toggleTheme}
      />

      <main className="content" ref={contentRef}>
        <div className="content-inner" key={page}>
          {page === "overview" ? (
            <Overview
              device={{ ...currentDevice, connected }}
              connected={connected}
              onNavigate={navigate}
              onConnect={connect}
              onDisconnect={disconnect}
              verificationCode={latestCode}
              onOpenMessages={openMessages}
              notify={notify}
            />
          ) : null}
          {page === "mirror" ? <Mirror notify={notify} serial={serial} /> : null}
          {page === "files" ? (
            <Files
              notify={notify}
              serial={serial}
              storageTotal={currentDevice.storageTotal}
              storageFree={currentDevice.storageFree}
              transfers={transfers}
              refreshKey={fileRevision}
              onAddTransfer={addTransfer}
              onRemoveTransfer={removeTransfer}
              onCancelTransfer={cancelTransferItem}
            />
          ) : null}
          {page === "messages" ? (
            <Messages
              notify={notify}
              serial={serial}
              refreshKey={smsVersion}
              focusAddress={smsFocus}
              onFocusHandled={clearSmsFocus}
            />
          ) : null}
          {page === "settings" ? (
            <Settings
              theme={theme}
              setTheme={setTheme}
              notify={notify}
              onTestSms={demoSms}
              onSmsSettingsChange={updateSmsWatch}
              serial={serial}
              connected={connected}
              onWifiConnected={handleWifiConnected}
              onClipboardSettingsChange={refreshClipboardSync}
            />
          ) : null}
        </div>
      </main>

      <Toast message={toast} />
      {smsNotice ? (
        <SmsNotice
          notice={smsNotice}
          onClose={() => setSmsNotice(null)}
          onView={openSmsNotice}
          onCopy={() => void copySmsCode()}
        />
      ) : null}
    </div>
  );
}
