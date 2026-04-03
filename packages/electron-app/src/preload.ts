/**
 * Symphony Electron Preload Script
 *
 * contextBridge 経由で renderer プロセスに安全な IPC メソッドを公開する。
 * renderer からは window.symphonyBridge でアクセス可能。
 */

import { contextBridge, ipcRenderer } from "electron";
import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import type { LocalControlPlaneSnapshot } from "./local-control-plane.js";

// メインプロセスから送信されるサーバー設定を renderer の window に注入する。
// web-app の api-client.ts が window.__SYMPHONY_CONFIG__.serverUrl を参照する。
ipcRenderer.on(
  "symphony:server-config",
  (_event, serverConfig: { serverUrl: string }) => {
    (globalThis as Record<string, unknown>).__SYMPHONY_CONFIG__ = serverConfig;
  },
);

ipcRenderer.on(
  "symphony:local-control-plane-state",
  (_event, snapshot: LocalControlPlaneSnapshot) => {
    (
      globalThis as typeof globalThis & {
        __SYMPHONY_LOCAL_CONTROL_PLANE__?: LocalControlPlaneSnapshot;
      }
    ).__SYMPHONY_LOCAL_CONTROL_PLANE__ = snapshot;
  },
);

contextBridge.exposeInMainWorld("symphonyBridge", {
  /** アプリ設定を取得 */
  getConfig: () => ipcRenderer.invoke("ipc:get-config"),

  /** ネイティブ通知を表示 */
  showNotification: (title: string, body: string) =>
    ipcRenderer.invoke("ipc:show-notification", title, body),

  /** トレイのバッジ・ツールチップを更新 */
  updateTray: (count: number) => ipcRenderer.invoke("ipc:update-tray", count),

  /** Local Control Plane の現在状態を取得 */
  getLocalControlPlaneState: () =>
    ipcRenderer.invoke("ipc:get-local-control-plane-state"),

  /** 選択中 boundary を更新 */
  setLocalControlPlaneBoundary: (boundary: Boundary) =>
    ipcRenderer.invoke("ipc:set-local-control-plane-boundary", boundary),

  /** connector 設定を一括置換 */
  replaceConnectorConfigurations: (configurations: ConnectorConfiguration[]) =>
    ipcRenderer.invoke("ipc:replace-connector-configurations", configurations),

  /** connector 設定を追加または更新 */
  upsertConnectorConfiguration: (configuration: ConnectorConfiguration) =>
    ipcRenderer.invoke("ipc:upsert-connector-configuration", configuration),

  /** ambient task を追加または更新 */
  upsertAmbientTask: (task: AmbientTask) =>
    ipcRenderer.invoke("ipc:upsert-ambient-task", task),

  /** 短期記憶を置き換える */
  replaceShortTermMemory: (entries: ShortTermMemoryEntry[]) =>
    ipcRenderer.invoke("ipc:replace-short-term-memory", entries),

  /** 長期記憶を置き換える */
  replaceLongTermMemory: (entries: LongTermMemoryEntry[]) =>
    ipcRenderer.invoke("ipc:replace-long-term-memory", entries),

  /** 軽量テキスト入力を ambient task として取り込む */
  ingestTextCapture: (input: string, boundary: Boundary) =>
    ipcRenderer.invoke("ipc:ingest-text-capture", input, boundary),

  /** メインプロセスからのナビゲーション指示を受け取る */
  onNavigate: (callback: (view: string) => void) => {
    ipcRenderer.on("navigate", (_event, view: string) => callback(view));
  },

  /** Local Control Plane 状態更新を受け取る */
  onLocalControlPlaneState: (callback: (snapshot: LocalControlPlaneSnapshot) => void) => {
    ipcRenderer.on("symphony:local-control-plane-state", (_event, snapshot) =>
      callback(snapshot),
    );
  },
});
