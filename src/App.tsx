import { useCallback, useEffect, useRef, useState } from "react";
import { device, verificationCode } from "./mock/data";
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

export default function App() {
  const { theme, setTheme, resolved } = useTheme();
  const [page, setPage] = useState<PageId>("overview");
  const [connected, setConnected] = useState(() => !isTauri());
  const [serial, setSerial] = useState<string | null>(null);
  const [liveDevice, setLiveDevice] = useState<Device | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const contentRef = useRef<HTMLElement | null>(null);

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

  const scan = useCallback(async () => {
    if (!isTauri()) {
      setConnected(true);
      return;
    }

    try {
      const devices = await listDevices();
      const active = devices.find((item) => item.state === "device");
      if (!active) {
        setSerial(null);
        setLiveDevice(null);
        setConnected(false);
        return;
      }

      const info = await getDeviceInfo(active.serial);
      setSerial(active.serial);
      setLiveDevice(toDevice(info));
      setConnected(true);
    } catch {
      setSerial(null);
      setLiveDevice(null);
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    if (isTauri()) void scan();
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
    void scan();
  };
  const disconnect = () => {
    setConnected(false);
    setSerial(null);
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
          {page === "mirror" ? <Mirror notify={notify} /> : null}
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
