import type {
  CoreEnvelope,
  CleanPayload,
  RebuildRegistryPayload,
  ImportCurrentAccountPayload,
  AccountListPayload,
  AutoSwitchConfigPayload,
  ApiProxyMode,
  ApiModePayload,
  ApiProxyDetectPayload,
  ApiProxyTestPayload,
  CoreSnapshotPayload,
  UpdateInstallabilityPayload,
  DaemonRunPayload,
  AutoSwitchLogPayload,
  DiagnosePayload,
  McpServerListPayload,
  McpServerMutationPayload,
  McpServerRemovePayload,
  SkillListPayload,
  RecentSessionsPayload,
  SessionDetailPayload,
  UsagePayload,
  SkillBackupListPayload,
  SkillImportPayload,
  SkillRemovePayload,
  SkillRestorePayload,
  SkillDeleteBackupPayload,
  CustomInstructionPreviewPayload,
  CustomInstructionStatePayload,
  ImageGenerationCompatibilityPayload,
} from "@/types";
import { isTauriRuntime } from "@/lib/tauri-runtime";

type McpUpsertInput = {
  name: string;
  transport: string;
  enabled: boolean;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
  environment?: Record<string, string>;
};

type CustomInstructionApplyInput = {
  content: string;
  templateCode?: string;
  templateTitle?: string;
  source?: string;
};

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauriRuntime()) {
    const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
    return tauriInvoke<T>(cmd, args);
  }
  throw new Error(`Command "${cmd}" is only available in Tauri runtime`);
}

export const api = {
  loadSnapshot: (localOnly = false) =>
    invoke<CoreEnvelope<CoreSnapshotPayload>>("load_snapshot", { localOnly }),

  clean: () =>
    invoke<CoreEnvelope<CleanPayload>>("clean"),

  rebuildRegistry: () =>
    invoke<CoreEnvelope<RebuildRegistryPayload>>("rebuild_registry"),

  importCurrentAccount: () =>
    invoke<CoreEnvelope<ImportCurrentAccountPayload>>("import_current_account"),

  listAccounts: () =>
    invoke<CoreEnvelope<AccountListPayload>>("list_accounts"),

  setAutoSwitch: (enabled: boolean) =>
    invoke<CoreEnvelope<AutoSwitchConfigPayload>>("set_auto_switch", { enabled }),

  configureAutoSwitch: (threshold5hPercent?: number, thresholdWeeklyPercent?: number) =>
    invoke<CoreEnvelope<AutoSwitchConfigPayload>>("configure_auto_switch", {
      threshold5hPercent,
      thresholdWeeklyPercent,
    }),

  setApiProxyConfig: (mode: ApiProxyMode, url?: string) =>
    invoke<CoreEnvelope<ApiModePayload>>("set_api_proxy_config", { mode, url }),

  getUsageRefreshInterval: () =>
    invoke<string>("get_usage_refresh_interval"),

  setUsageRefreshInterval: (interval: string) =>
    invoke<string>("set_usage_refresh_interval", { interval }),

  testApiProxyConfig: (mode: ApiProxyMode, url?: string) =>
    invoke<CoreEnvelope<ApiProxyTestPayload>>("test_api_proxy_config", { mode, url }),

  detectApiProxyConfig: () =>
    invoke<CoreEnvelope<ApiProxyDetectPayload>>("detect_api_proxy_config"),

  checkUpdateInstallability: () =>
    invoke<UpdateInstallabilityPayload>("check_update_installability"),

  runDaemonOnce: () =>
    invoke<CoreEnvelope<DaemonRunPayload>>("run_daemon_once"),

  previewAutoSwitch: () =>
    invoke<CoreEnvelope<DaemonRunPayload>>("preview_auto_switch"),

  loadAutoSwitchLog: (limit = 20) =>
    invoke<CoreEnvelope<AutoSwitchLogPayload>>("load_auto_switch_log", { limit }),

  diagnose: () =>
    invoke<CoreEnvelope<DiagnosePayload>>("diagnose"),

  loadImageGenerationCompatibility: () =>
    invoke<CoreEnvelope<ImageGenerationCompatibilityPayload>>("load_image_generation_compatibility"),

  disableImageGenerationForRelay: () =>
    invoke<CoreEnvelope<ImageGenerationCompatibilityPayload>>("disable_image_generation_for_relay"),

  restartCodex: () =>
    invoke<void>("restart_codex"),

  launchCodex: () =>
    invoke<void>("launch_codex"),

  gracefulRestartForUpdate: () =>
    invoke<void>("graceful_restart_for_update"),

  loadMcpServers: () =>
    invoke<CoreEnvelope<McpServerListPayload>>("load_mcp_servers"),

  upsertMcpServer: (config: McpUpsertInput) =>
    invoke<CoreEnvelope<McpServerMutationPayload>>("upsert_mcp_server", {
      name: config.name,
      transport: config.transport,
      enabled: config.enabled,
      command: config.command ?? null,
      args: config.args ?? [],
      url: config.url ?? null,
      headers: config.headers ?? {},
      environment: config.environment ?? {},
    }),

  setMcpServerEnabled: (name: string, enabled: boolean) =>
    invoke<CoreEnvelope<McpServerMutationPayload>>("set_mcp_server_enabled", { name, enabled }),

  removeMcpServer: (name: string) =>
    invoke<CoreEnvelope<McpServerRemovePayload>>("remove_mcp_server", { name }),

  loadInstalledSkills: () =>
    invoke<CoreEnvelope<SkillListPayload>>("load_installed_skills"),

  loadRecentSessions: (limit = 6) =>
    invoke<CoreEnvelope<RecentSessionsPayload>>("load_recent_sessions", { limit }),

  loadSessionDetail: (path: string) =>
    invoke<CoreEnvelope<SessionDetailPayload>>("load_session_detail", { path }),

  loadUsage: () =>
    invoke<CoreEnvelope<UsagePayload>>("load_usage"),

  loadSkillBackups: () =>
    invoke<CoreEnvelope<SkillBackupListPayload>>("load_skill_backups"),

  importSkill: (path: string) =>
    invoke<CoreEnvelope<SkillImportPayload>>("import_skill", { path }),

  removeSkill: (id: string) =>
    invoke<CoreEnvelope<SkillRemovePayload>>("remove_skill", { id }),

  restoreSkillBackup: (id: string) =>
    invoke<CoreEnvelope<SkillRestorePayload>>("restore_skill_backup", { id }),

  deleteSkillBackup: (id: string) =>
    invoke<CoreEnvelope<SkillDeleteBackupPayload>>("delete_skill_backup", { id }),

  loadCustomInstructionState: () =>
    invoke<CoreEnvelope<CustomInstructionStatePayload>>("load_custom_instruction_state"),

  previewCustomInstructionApply: (content: string) =>
    invoke<CoreEnvelope<CustomInstructionPreviewPayload>>("preview_custom_instruction_apply", {
      content,
    }),

  applyCustomInstruction: (params: CustomInstructionApplyInput) =>
    invoke<CoreEnvelope<CustomInstructionStatePayload>>("apply_custom_instruction", {
      content: params.content,
      templateCode: params.templateCode ?? null,
      templateTitle: params.templateTitle ?? null,
      source: params.source ?? null,
    }),

  clearCustomInstructionBlock: () =>
    invoke<CoreEnvelope<CustomInstructionStatePayload>>("clear_custom_instruction_block"),

  rollbackCustomInstruction: (historyId: string) =>
    invoke<CoreEnvelope<CustomInstructionStatePayload>>("rollback_custom_instruction", { historyId }),

  hasNotch: () =>
    invoke<boolean>("has_notch").catch(() => false),

  getHotspotEnabled: () =>
    invoke<boolean>("get_hotspot_enabled"),

  setHotspotEnabled: (enabled: boolean) =>
    invoke<boolean>("set_hotspot_enabled", { enabled }),

  focusMainWindow: () =>
    invoke<void>("focus_main_window"),

  hotspotReady: () =>
    invoke<void>("hotspot_ready"),

  openPath: (path: string) =>
    invoke<void>("open_path", { path }),

  openBundledDoc: (doc: "validation-guide" | "release-notes") =>
    invoke<void>("open_bundled_doc", { doc }),

  getSystemInfo: () =>
    invoke<{ os: string; osVersion: string; arch: string; hostname: string }>("get_system_info"),
};
