/**
 * Symphony Electron メインプロセス
 *
 * - BrowserWindow 作成
 * - System Tray（常駐）
 * - グローバルショートカット登録
 * - ネイティブ通知
 * - IPC ハンドラ
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  Tray,
} from "electron";
import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { LocalControlPlane } from "./local-control-plane.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface ElectronAppConfig {
  serverUrl: string;
  enableTray: boolean;
  enableGlobalShortcuts: boolean;
  enableNotifications: boolean;
}

export const DEFAULT_CONFIG: ElectronAppConfig = {
  serverUrl: process.env.SYMPHONY_SERVER_URL ?? "http://localhost:3000",
  enableTray: true,
  enableGlobalShortcuts: true,
  enableNotifications: true,
};

// ---------------------------------------------------------------------------
// Window State Persistence
// ---------------------------------------------------------------------------

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

const DEFAULT_WINDOW_STATE: WindowState = {
  width: 1200,
  height: 800,
  isMaximized: false,
};

function getWindowStatePath(): string {
  return join(app.getPath("userData"), "window-state.json");
}

function loadWindowState(): WindowState {
  try {
    const filePath = getWindowStatePath();
    if (existsSync(filePath)) {
      const data = readFileSync(filePath, "utf-8");
      const parsed: unknown = JSON.parse(data);
      if (parsed && typeof parsed === "object") {
        const state = parsed as Partial<WindowState>;
        return {
          x: typeof state.x === "number" ? state.x : undefined,
          y: typeof state.y === "number" ? state.y : undefined,
          width:
            typeof state.width === "number" && state.width > 0
              ? state.width
              : DEFAULT_WINDOW_STATE.width,
          height:
            typeof state.height === "number" && state.height > 0
              ? state.height
              : DEFAULT_WINDOW_STATE.height,
          isMaximized:
            typeof state.isMaximized === "boolean" ? state.isMaximized : false,
        };
      }
    }
  } catch {
    // ファイルが壊れている場合はデフォルトを使う
  }
  return { ...DEFAULT_WINDOW_STATE };
}

function saveWindowState(win: BrowserWindow): void {
  try {
    const state: WindowState = {
      isMaximized: win.isMaximized(),
      ...(!win.isMaximized()
        ? {
            ...win.getBounds(),
          }
        : {
            width: DEFAULT_WINDOW_STATE.width,
            height: DEFAULT_WINDOW_STATE.height,
          }),
    };
    const dir = app.getPath("userData");
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(getWindowStatePath(), JSON.stringify(state, null, 2));
  } catch {
    // 保存失敗は無視する
  }
}

// ---------------------------------------------------------------------------
// Globals
// ---------------------------------------------------------------------------

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let currentTriageCount = 0;
let isQuitting = false;
let localControlPlane: LocalControlPlane | null = null;
const config: ElectronAppConfig = { ...DEFAULT_CONFIG };

function getControlPlaneStatePath(): string {
  return join(app.getPath("userData"), "local-control-plane.sqlite");
}

function emitLocalControlPlaneState(): void {
  if (!mainWindow || !localControlPlane) return;
  mainWindow.webContents.send(
    "symphony:local-control-plane-state",
    localControlPlane.getSnapshot(),
  );
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function createTrayIcon(): Electron.NativeImage {
  // 16x16 の最小限テンプレートアイコン (1px の丸)
  // 実運用では適切なアイコンファイルを使用する
  const size = 16;
  const canvas = Buffer.alloc(size * size * 4, 0);
  // 中心に白い円を描く (テンプレートイメージ)
  const cx = size / 2;
  const cy = size / 2;
  const r = 6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      if (dist <= r) {
        const idx = (y * size + x) * 4;
        canvas[idx] = 255; // R
        canvas[idx + 1] = 255; // G
        canvas[idx + 2] = 255; // B
        canvas[idx + 3] = 255; // A
      }
    }
  }

  const image = nativeImage.createFromBuffer(canvas, {
    width: size,
    height: size,
  });
  image.setTemplateImage(true);
  return image;
}

function buildTrayTooltip(count: number): string {
  if (count > 0) {
    return `Symphony - ${count}件の判断待ち`;
  }
  return "Symphony";
}

function buildTrayContextMenu(): Electron.Menu {
  return Menu.buildFromTemplate([
    {
      label: "ダッシュボードを開く",
      click: () => {
        showAndFocusWindow();
      },
    },
    { type: "separator" },
    {
      label: "終了",
      click: () => {
        app.quit();
      },
    },
  ]);
}

function setupTray(): void {
  if (!config.enableTray) return;

  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip(buildTrayTooltip(0));
  tray.setContextMenu(buildTrayContextMenu());

  tray.on("click", () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        showAndFocusWindow();
      }
    }
  });
}

function updateTray(count: number): void {
  currentTriageCount = count;
  if (tray) {
    tray.setToolTip(buildTrayTooltip(count));
  }
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function createWindow(): void {
  const windowState = loadWindowState();

  mainWindow = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    ...(windowState.x !== undefined && windowState.y !== undefined
      ? { x: windowState.x, y: windowState.y }
      : {}),
    minWidth: 800,
    minHeight: 600,
    title: "Symphony",
    show: false,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (windowState.isMaximized) {
    mainWindow.maximize();
  }

  // ウィンドウ状態を保存
  mainWindow.on("close", (event) => {
    if (mainWindow) {
      saveWindowState(mainWindow);

      // macOS ではトレイ常駐のため、閉じるではなく隠す
      // ただし app.quit() 経由の場合は終了を許可する
      if (!isQuitting && config.enableTray) {
        event.preventDefault();
        mainWindow.hide();
        return;
      }
    }
  });

  mainWindow.on("ready-to-show", () => {
    // renderer にサーバー設定を送信（api-client.ts が参照する）
    mainWindow?.webContents.send("symphony:server-config", {
      serverUrl: config.serverUrl,
    });
    emitLocalControlPlaneState();
    mainWindow?.show();
  });

  // Web アプリの URL を読み込む
  // 開発時: localhost:5173 (Vite dev server)
  // 本番時: ローカルの index.html にフォールバック
  loadContent(mainWindow);
}

async function loadContent(win: BrowserWindow): Promise<void> {
  const devUrl = process.env.VITE_DEV_URL ?? "http://localhost:5173";

  try {
    // まず開発サーバーへの接続を試みる
    await win.loadURL(devUrl);
  } catch {
    // 開発サーバーが起動していない場合、ビルド済み web-app を読み込む
    const webAppDistPath = join(__dirname, "..", "web-app-dist", "index.html");
    if (existsSync(webAppDistPath)) {
      await win.loadFile(webAppDistPath);
    } else {
      // レガシーフォールバック: 旧パスの index.html を試す
      const htmlPath = join(__dirname, "..", "index.html");
      if (existsSync(htmlPath)) {
        await win.loadFile(htmlPath);
      } else {
        // いずれもない場合、インライン HTML を表示
        await win.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(
            buildFallbackHtml(),
          )}`,
        );
      }
    }
  }
}

function buildFallbackHtml(): string {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Symphony</title>
  <style>
    body {
      font-family: 'Inter', 'Noto Sans JP', sans-serif;
      background: #FFFFFF;
      color: #374151;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100vh;
      margin: 0;
    }
    .loading {
      text-align: center;
      color: #9CA3AF;
    }
    .loading p { margin: 0.5em 0; }
  </style>
</head>
<body>
  <div class="loading">
    <p>Symphony を読み込み中...</p>
    <p style="font-size: 0.85em;">Web アプリが起動していません。pnpm dev で開発サーバーを起動してください。</p>
  </div>
</body>
</html>`;
}

function showAndFocusWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

// ---------------------------------------------------------------------------
// Global Shortcuts
// ---------------------------------------------------------------------------

function registerGlobalShortcuts(): void {
  if (!config.enableGlobalShortcuts) return;

  // CommandOrControl+Shift+S で Symphony ウィンドウを表示 / フォーカス
  globalShortcut.register("CommandOrControl+Shift+S", () => {
    showAndFocusWindow();
  });
}

function unregisterGlobalShortcuts(): void {
  globalShortcut.unregisterAll();
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

function showTriageNotification(count: number): void {
  if (!config.enableNotifications) return;
  if (!Notification.isSupported()) return;

  const notification = new Notification({
    title: "Symphony",
    body: `${count}件の新しいタスク`,
  });

  notification.on("click", () => {
    showAndFocusWindow();
    // renderer にトリアージビューへのナビゲーションを指示
    mainWindow?.webContents.send("navigate", "triage");
  });

  notification.show();
}

function showTaskCompletedNotification(taskId: string): void {
  if (!config.enableNotifications) return;
  if (!Notification.isSupported()) return;

  const notification = new Notification({
    title: "Symphony",
    body: `タスク完了: ${taskId}`,
  });

  notification.on("click", () => {
    showAndFocusWindow();
    mainWindow?.webContents.send("navigate", "tasks");
  });

  notification.show();
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------

function setupIpcHandlers(): void {
  ipcMain.handle("ipc:get-config", () => {
    return config;
  });

  ipcMain.handle(
    "ipc:show-notification",
    (_event, title: string, body: string) => {
      if (!config.enableNotifications) return;
      if (!Notification.isSupported()) return;

      const notification = new Notification({ title, body });

      notification.on("click", () => {
        showAndFocusWindow();
      });

      notification.show();
    },
  );

  ipcMain.handle("ipc:get-triage-count", () => {
    return currentTriageCount;
  });

  ipcMain.handle("ipc:update-tray", (_event, count: number) => {
    updateTray(count);
  });

  ipcMain.handle("ipc:get-local-control-plane-state", () => {
    return localControlPlane?.getSnapshot() ?? null;
  });

  ipcMain.handle("ipc:set-local-control-plane-boundary", (_event, boundary: Boundary) => {
    const snapshot = localControlPlane?.setSelectedBoundary(boundary) ?? null;
    emitLocalControlPlaneState();
    return snapshot;
  });

  ipcMain.handle(
    "ipc:replace-connector-configurations",
    (_event, configurations: ConnectorConfiguration[]) => {
      const snapshot =
        localControlPlane?.replaceConnectorConfigurations(configurations) ??
        null;
      emitLocalControlPlaneState();
      return snapshot;
    },
  );

  ipcMain.handle(
    "ipc:upsert-connector-configuration",
    (_event, configuration: ConnectorConfiguration) => {
      const snapshot =
        localControlPlane?.upsertConnectorConfiguration(configuration) ?? null;
      emitLocalControlPlaneState();
      return snapshot;
    },
  );

  ipcMain.handle("ipc:upsert-ambient-task", (_event, task: AmbientTask) => {
    const snapshot = localControlPlane?.upsertAmbientTask(task) ?? null;
    emitLocalControlPlaneState();
    return snapshot;
  });

  ipcMain.handle(
    "ipc:replace-short-term-memory",
    (_event, entries: ShortTermMemoryEntry[]) => {
      const snapshot =
        localControlPlane?.replaceShortTermMemoryEntries(entries) ?? null;
      emitLocalControlPlaneState();
      return snapshot;
    },
  );

  ipcMain.handle(
    "ipc:replace-long-term-memory",
    (_event, entries: LongTermMemoryEntry[]) => {
      const snapshot =
        localControlPlane?.replaceLongTermMemoryEntries(entries) ?? null;
      emitLocalControlPlaneState();
      return snapshot;
    },
  );

  ipcMain.handle(
    "ipc:ingest-text-capture",
    (_event, input: string, boundary: Boundary) => {
      const snapshot = localControlPlane?.ingestTextCapture(input, boundary) ?? null;
      emitLocalControlPlaneState();
      return snapshot;
    },
  );
}

// ---------------------------------------------------------------------------
// App Lifecycle
// ---------------------------------------------------------------------------

// 単一インスタンスロック
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    // 2つ目のインスタンスが起動された場合、既存ウィンドウをフォーカス
    showAndFocusWindow();
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.whenReady().then(() => {
    localControlPlane = new LocalControlPlane(getControlPlaneStatePath());
    setupIpcHandlers();
    createWindow();
    setupTray();
    registerGlobalShortcuts();
  });

  app.on("window-all-closed", () => {
    // macOS ではトレイ常駐のため、ウィンドウが閉じてもアプリを終了しない
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    // macOS: Dock アイコンクリックでウィンドウを再表示
    showAndFocusWindow();
  });

  app.on("will-quit", () => {
    unregisterGlobalShortcuts();
  });
}

// エクスポート（テストやモジュール参照用）
export { showTaskCompletedNotification, showTriageNotification };
