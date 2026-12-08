export const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function getAppWindow() {
  if (!isTauri()) return null;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export async function minimizeWindow() {
  const window = await getAppWindow();
  await window?.minimize();
}

export async function toggleMaximizeWindow() {
  const window = await getAppWindow();
  await window?.toggleMaximize();
}

export async function closeWindow() {
  const window = await getAppWindow();
  await window?.close();
}
