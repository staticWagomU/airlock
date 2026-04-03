/**
 * Symphony Electron IPC Bridge 型定義
 *
 * preload.ts で contextBridge 経由で公開される API の型を定義する。
 * renderer プロセスから window.symphonyBridge でアクセスできる。
 */

import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import type { ElectronAppConfig } from "./main.js";
import type { LocalControlPlaneSnapshot } from "./local-control-plane.js";

/** renderer プロセスに公開される IPC ブリッジ */
export interface SymphonyBridge {
  /** アプリ設定を取得 */
  getConfig: () => Promise<ElectronAppConfig>;
  /** ネイティブ通知を表示 */
  showNotification: (title: string, body: string) => Promise<void>;
  /** トレイのバッジ・ツールチップを更新 */
  updateTray: (count: number) => Promise<void>;
  /** Local Control Plane の現在状態を取得 */
  getLocalControlPlaneState: () => Promise<LocalControlPlaneSnapshot | null>;
  /** 選択中 boundary を更新 */
  setLocalControlPlaneBoundary: (
    boundary: Boundary,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** connector 設定を一括置換 */
  replaceConnectorConfigurations: (
    configurations: ConnectorConfiguration[],
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** connector 設定を追加または更新 */
  upsertConnectorConfiguration: (
    configuration: ConnectorConfiguration,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** ambient task を追加または更新 */
  upsertAmbientTask: (
    task: AmbientTask,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** 短期記憶を置き換える */
  replaceShortTermMemory: (
    entries: ShortTermMemoryEntry[],
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** 長期記憶を置き換える */
  replaceLongTermMemory: (
    entries: LongTermMemoryEntry[],
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** 軽量テキスト入力を ambient task として取り込む */
  ingestTextCapture: (
    input: string,
    boundary: Boundary,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  /** メインプロセスからのナビゲーション指示を受け取る */
  onNavigate: (callback: (view: string) => void) => void;
  /** Local Control Plane 状態更新を受け取る */
  onLocalControlPlaneState: (
    callback: (snapshot: LocalControlPlaneSnapshot) => void,
  ) => void;
}

/** renderer に注入されるサーバー設定 */
export interface SymphonyConfig {
  serverUrl: string;
}

/** Window 型を拡張して symphonyBridge と __SYMPHONY_CONFIG__ を追加 */
declare global {
  interface Window {
    symphonyBridge: SymphonyBridge;
    __SYMPHONY_CONFIG__?: SymphonyConfig;
    __SYMPHONY_LOCAL_CONTROL_PLANE__?: LocalControlPlaneSnapshot;
  }
}
