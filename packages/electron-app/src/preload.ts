/**
 * Symphony Electron Preload Script
 *
 * contextBridge 経由で renderer プロセスに安全な IPC メソッドを公開する。
 * renderer からは window.symphonyBridge でアクセス可能。
 */

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("symphonyBridge", {
  /** アプリ設定を取得 */
  getConfig: () => ipcRenderer.invoke("ipc:get-config"),

  /** ネイティブ通知を表示 */
  showNotification: (title: string, body: string) =>
    ipcRenderer.invoke("ipc:show-notification", title, body),

  /** トレイのバッジ・ツールチップを更新 */
  updateTray: (count: number) => ipcRenderer.invoke("ipc:update-tray", count),

  /** メインプロセスからのナビゲーション指示を受け取る */
  onNavigate: (callback: (view: string) => void) => {
    ipcRenderer.on("navigate", (_event, view: string) => callback(view));
  },
});
