// TODO: Electron メインプロセス
// - BrowserWindow 作成
// - Tray アイコン（常駐）
// - グローバルショートカット登録
// - ネイティブ通知
// - Worker（MacBook 用タスク実行）

/**
 * Symphony Electron App
 *
 * Desktop client with:
 * - System tray integration
 * - Global keyboard shortcuts (Cmd+K command palette)
 * - Native notifications for triage decisions
 * - Local worker for task execution on MacBook
 */

// Placeholder: Electron will be added when the core server/UI are stable
export interface ElectronAppConfig {
  serverUrl: string;
  enableTray: boolean;
  enableGlobalShortcuts: boolean;
  enableNotifications: boolean;
}

export const DEFAULT_CONFIG: ElectronAppConfig = {
  serverUrl: "http://localhost:3000",
  enableTray: true,
  enableGlobalShortcuts: true,
  enableNotifications: true,
};

// TODO: Implement with electron package
// import { app, BrowserWindow, Tray, globalShortcut } from "electron";
