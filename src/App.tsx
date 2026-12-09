import { useCallback, useEffect, useRef, useState } from "react";
import { device, verificationCode } from "./mock/data";
import { useI18n } from "./i18n";
import { useTheme } from "./hooks/useTheme";
import { getDeviceInfo, listDevices, toDevice } from "./lib/adb";
import { isTauri } from "./lib/tauri";
import type { Device, PageId } from "./types";
import { TopBar } from "./components/TopBar";
import { Overview } from "./pages/Overview";
import { Mirror } from "./pages/Mirror";
import { Files } from "./pages/Files";
import { Messages } from "./pages/Messages";
import { Settings } from "./pages/Settings";
import { Toast } from "./components/Toast";

function formatFailure(error: unknown) {
  const text = String(error).replace(/\s+/g, " ").trim();
  if (!text) return "unknown error";
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

export default function App() {
  const { t } = useI18n();
  const { theme, setTheme, resolved } = useTheme();
  const [page, setPage] = useState<PageId>("overview");
  const [connected, setConnected] = useState(() => !isTauri());
  const [serial, setSerial] = useState<string | null>(null);
  const [liveDevice, setLiveDevice] = useState<Device | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const contentRef = useRef<HTMLElement | null>(null);
  const pausedRef = useRef(false);
  const scanningRef = useRef(false);
  const connectedRef = useRef(connected);
  const serialRef = useRef(serial);
  const lastFailureRef = useRef<string | null>(null);
  connectedRef.current = connected;
  serialRef.current = serial;

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [page]);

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

  const failConnection = useCallback(
    (error: unknown) => {
      if (pausedRef.current) return;
      setConnected(false);
      connectedRef.current = false;
      setSerial(null);
      serialRef.current = null;
      setLiveDevice(null);
      setPage("overview");

      const reason = formatFailure(error);
      if (lastFailureRef.current !== reason) {
        lastFailureRef.current = reason;
        notify(t("toast.connectFailedDetail", { reason }));
      }
    },
    [notify, t],
  );

  const scan = useCallback(
    async (manual = false) => {
      if (!isTauri()) {
        setConnected(true);
        return;
      }
      if (pausedRef.current || scanningRef.current) return;

      scanningRef.current = true;
      try {
        const devices = await listDevices();
        if (pausedRef.current) return;

        const active = devices.find((item) => item.state === "device");
        if (!active) {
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

        if (connectedRef.current && serialRef.current === active.serial) {
          return;
        }

        const info = await getDeviceInfo(active.serial);
        if (pausedRef.current) return;

        const nextDevice = toDevice(info);
        setSerial(active.serial);
        serialRef.current = active.serial;
        setLiveDevice(nextDevice);
        setConnected(true);
        connectedRef.current = true;
        lastFailureRef.current = null;
        notify(t("toast.connectSuccess"));
      } catch (error) {
        failConnection(error);
      } finally {
        scanningRef.current = false;
      }
    },
    [failConnection, notify, t],
  );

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
        setPage(pages[Number(event.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = () => {
    setTheme(resolved === "dark" ? "light" : "dark");
  };

  const connect = () => {
    pausedRef.current = false;
    lastFailureRef.current = null;
    void scan(true);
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
  };

  const currentDevice = liveDevice ?? device;

  return (
    <div className="app-shell">
      <TopBar
        page={page}
        onNavigate={setPage}
        device={{ ...currentDevice, connected }}
        unread={3}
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
              onNavigate={setPage}
              onConnect={connect}
              onDisconnect={disconnect}
              verificationCode={verificationCode}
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
            />
          ) : null}
          {page === "messages" ? (
            <Messages notify={notify} serial={serial} />
          ) : null}
          {page === "settings" ? (
            <Settings theme={theme} setTheme={setTheme} notify={notify} />
          ) : null}
        </div>
      </main>

      <Toast message={toast} />
    </div>
  );
}
