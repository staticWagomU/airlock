/**
 * Symphony Electron IPC Bridge 型定義
 *
 * preload.ts で contextBridge 経由で公開される API の型を定義する。
 * renderer プロセスから window.symphonyBridge でアクセスできる。
 */

import type { ElectronAppConfig } from "./main.js";

/** renderer プロセスに公開される IPC ブリッジ */
export interface SymphonyBridge {
  /** アプリ設定を取得 */
  getConfig: () => Promise<ElectronAppConfig>;
  /** ネイティブ通知を表示 */
  showNotification: (title: string, body: string) => Promise<void>;
  /** トレイのバッジ・ツールチップを更新 */
  updateTray: (count: number) => Promise<void>;
  /** メインプロセスからのナビゲーション指示を受け取る */
  onNavigate: (callback: (view: string) => void) => void;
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
  }
}
