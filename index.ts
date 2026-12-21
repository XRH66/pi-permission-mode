// starter-slice1/extensions/permission-mode/index.ts
// Real session-scoped execution permission gate for @earendil-works/pi-coding-agent >= 1.10.0 on Win11 x64.
// Modes:
//   - "readonly": blocks write/edit/bash/powershell/bg_run and mutating tools; allows read/search/planning tools.
//   - "confirm":  allows read-only tools automatically; prompts user via ctx.ui.confirm (blockedKind: "permission")
//                 before executing file writes, edits, shell commands, or mutating MCP/background tools.
//   - "full":     (default) allows workspace operations directly (dcc-mutex binary asset guard still applies).
// Controlled via `/perm [readonly|confirm|full]` (zero LLM token cost) and persisted in session JSONL via appendEntry.

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export type PermissionMode = "readonly" | "confirm" | "full";

const ENTRY_TYPE = "xh_permission_mode";
const VALID_MODES = new Set<PermissionMode>(["readonly", "confirm", "full"]);

const MODE_LABELS: Record<PermissionMode, string> = {
  readonly: "只读规划",
  confirm: "标准确认",
  full: "完全访问",
};

// Tools guaranteed to be read-only / non-mutating
const READ_ONLY_TOOLS = new Set<string>([
  "read",
  "grep",
  "find",
  "find_files",
  "ls",
  "glob",
  "list_dir",
  "view_file",
  "web_search",
  "search_web",
  "fetch_content",
  "submit_plan",
  "checkpoint_list",
  "ask_user",
  "orch_sync_tasks",
  "emit_progress",
  "bg_list",
  "bg_status",
  "bg_output",
  "bg_logs",
  "yield_to_subsessions",
  "list_sessions",
  "read_session",
]);

// Tools that always mutate workspace or execute arbitrary host commands
const MUTATING_TOOLS = new Set<string>([
  "write",
  "edit",
  "bash",
  "powershell",
  "bg_run",
  "bg_start",
  "bg_kill",
  "spawn_session",
  "send_session_message",
  "subagent",
]);

export function normalizeMode(raw: unknown): PermissionMode | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "readonly" || v === "read-only" || v === "plan" || v === "ro") return "readonly";
  if (v === "confirm" || v === "ask" || v === "standard" || v === "safe") return "confirm";
  if (v === "full" || v === "yolo" || v === "allow" || v === "auto") return "full";
  return VALID_MODES.has(v as PermissionMode) ? (v as PermissionMode) : null;
}

export function isMutatingTool(toolName: string): boolean {
  const name = toolName.trim();
  if (READ_ONLY_TOOLS.has(name)) return false;
  if (MUTATING_TOOLS.has(name)) return true;
  // Heuristic for MCP / extension tools: treat obvious read/list/get/search/inspect tools as read-only
  const lower = name.toLowerCase();
  const tail = lower.includes("__") ? lower.slice(lower.lastIndexOf("__") + 2) : lower;
  if (/^(get|list|read|view|show|find|search|grep|inspect|describe|status|health|check|ping|info)_?/.test(tail)) {
    return false;
  }
  return true;
}

const CODEMODE_TOOL = "codemode";
const MAX_APPROVED_PARENTS = 200;
const CODEMODE_PREVIEW_CHARS = 1200;

function summarizeToolAction(toolName: string, input: Record<string, unknown>): string {
  if (toolName === CODEMODE_TOOL) {
    const code = String(input.code ?? input.script ?? "").trim();
    const shown = code.length > CODEMODE_PREVIEW_CHARS ? code.slice(0, CODEMODE_PREVIEW_CHARS) + "\n…（已截断）" : code;
    return `codemode 脚本（批准后脚本里的写入与命令不再逐个确认）：\n${shown || "(empty script)"}`;
  }
  if (toolName === "bash" || toolName === "powershell" || toolName === "bg_run") {
    const cmd = String(input.command ?? input.cmd ?? "").trim();
    return `${toolName}: ${cmd.length > 220 ? cmd.slice(0, 220) + "…" : cmd || "(empty command)"}`;
  }
  if (toolName === "write" || toolName === "edit") {
    const target = String(input.path ?? input.file_path ?? "(unknown path)");
    return `${toolName}: ${target}`;
  }
  let preview = "";
  try {
    preview = JSON.stringify(input);
  } catch {
    preview = "";
  }
  if (preview.length > 180) preview = preview.slice(0, 180) + "…";
  return preview ? `${toolName}(${preview})` : toolName;
}

export default function permissionModeExtension(pi: ExtensionAPI) {
  let mode: PermissionMode = "full";
  // Tool calls the user approved in confirm mode. A codemode script's inner calls carry the outer call's id as
  // parentToolCallId, so one approval of the script covers the writes and commands it makes.
  const approvedParents = new Set<string>();
  const rememberApproved = (toolCallId: unknown): void => {
    if (typeof toolCallId !== "string" || toolCallId === "") return;
    approvedParents.add(toolCallId);
    while (approvedParents.size > MAX_APPROVED_PARENTS) {
      const oldest = approvedParents.values().next().value;
      if (oldest === undefined) break;
      approvedParents.delete(oldest);
    }
  };

  function restoreMode(ctx: ExtensionContext): void {
    mode = "full";
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "custom" && entry.customType === ENTRY_TYPE && entry.data && typeof entry.data === "object") {
        const parsed = normalizeMode((entry.data as { mode?: unknown }).mode);
        if (parsed !== null) mode = parsed;
      }
    }
    ctx.ui?.setStatus?.("xh_perm", `${MODE_LABELS[mode]} (${mode})`);
  }

  pi.on("session_start", async (_event, ctx) => restoreMode(ctx));
  pi.on("session_tree", async (_event, ctx) => restoreMode(ctx));

  pi.registerCommand("perm", {
    description: "查看或切换当前会话授权模式：/perm [readonly|confirm|full]",
    handler: async (args, ctx) => {
      const arg = (args ?? "").trim();
      if (arg === "") {
        ctx.ui?.notify?.(`当前授权模式：${MODE_LABELS[mode]} (${mode})`, "info");
        return;
      }
      const next = normalizeMode(arg);
      if (next === null) {
        ctx.ui?.notify?.(`不支持的授权模式「${arg}」，可选：readonly（只读规划）、confirm（标准确认）、full（完全访问）`, "warning");
        return;
      }
      mode = next;
      pi.appendEntry(ENTRY_TYPE, { mode, updatedAt: new Date().toISOString() });
      ctx.ui?.setStatus?.("xh_perm", `${MODE_LABELS[mode]} (${mode})`);
    },
  });

  pi.registerCommand("plan", {
    description: "进入只读规划模式（Plan Mode）：先调研出方案，审批通过后再解锁编辑",
    handler: async (_args, ctx) => {
      mode = "readonly";
      pi.appendEntry(ENTRY_TYPE, { mode, updatedAt: new Date().toISOString() });
      ctx.ui?.setStatus?.("xh_perm", `${MODE_LABELS[mode]} (${mode})`);
    },
  });

  pi.registerTool({
    name: "submit_plan",
    label: "Submit Plan",
    promptSnippet: "Submit a structured execution plan for user approval to unlock editing from Plan/readonly mode",
    description:
      "In Plan/readonly mode, submit a concise structured implementation plan for user approval. When approved, the session automatically switches from readonly to confirm/full execution mode so you can proceed.",
    parameters: Type.Object({
      title: Type.String({ description: "Concise plan title" }),
      summary: Type.String({ description: "1-2 sentence goal summary" }),
      steps: Type.Array(Type.String(), { minItems: 1, description: "Ordered execution steps" }),
      affectedFiles: Type.Optional(Type.Array(Type.String(), { description: "Files expected to be created or modified" })),
      requestedMode: Type.Optional(
        Type.Union([Type.Literal("confirm"), Type.Literal("full")], {
          description: "Target permission mode after approval (default: confirm)",
        }),
      ),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx: ExtensionContext) {
      const targetMode: PermissionMode = params.requestedMode === "full" ? "full" : "confirm";
      const stepsText = params.steps.map((s, idx) => `${idx + 1}. ${s}`).join("\n");
      const filesText =
        params.affectedFiles && params.affectedFiles.length > 0
          ? `\n\n预计涉及文件：\n${params.affectedFiles.map((f) => `- ${f}`).join("\n")}`
          : "";
      const body =
        `${params.summary}\n\n执行步骤：\n${stepsText}${filesText}\n\n` +
        `批准后将自动把授权模式切换为「${MODE_LABELS[targetMode]} (${targetMode})」并开始执行。`;

      if (!ctx.hasUI || typeof ctx.ui?.confirm !== "function") {
        return {
          content: [{ type: "text", text: "当前无交互确认界面，无法审批计划；请让用户手动切换授权模式。" }],
          details: { approved: false, mode },
        };
      }

      const approved = await ctx.ui.confirm(`批准执行计划：${params.title}`, body, { blockedKind: "permission" });
      if (!approved) {
        return {
          content: [{ type: "text", text: "用户暂未批准该计划，请根据用户意见调整方案后再提交。" }],
          details: { approved: false, mode },
        };
      }

      mode = targetMode;
      pi.appendEntry(ENTRY_TYPE, { mode, updatedAt: new Date().toISOString(), planTitle: params.title });
      ctx.ui?.setStatus?.("xh_perm", `${MODE_LABELS[mode]} (${mode})`);
      return {
        content: [
          {
            type: "text",
            text: `计划「${params.title}」已获用户批准！授权模式已自动切换为「${MODE_LABELS[mode]} (${mode})」，现在可以按步骤执行。`,
          },
        ],
        details: { approved: true, mode, title: params.title },
      };
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    if (mode === "full") return undefined;

    const toolName = String(event.toolName ?? "");
    if (!isMutatingTool(toolName)) return undefined;

    const input = (event.input ?? {}) as Record<string, unknown>;
    const summary = summarizeToolAction(toolName, input);

    if (mode === "readonly") {
      return {
        block: true,
        reason: `当前会话处于【只读规划】授权模式，已拦截写操作或命令执行（${summary}）。如需执行修改，请先将输入框左下角授权切换为「标准确认」或「完全访问」。`,
      };
    }

    // mode === "confirm"
    const parentId = (event as { parentToolCallId?: unknown }).parentToolCallId;
    if (typeof parentId === "string" && parentId !== "" && approvedParents.has(parentId)) return undefined;
    if (!ctx.hasUI || typeof ctx.ui?.confirm !== "function") {
      return {
        block: true,
        reason: `当前会话处于【标准确认】模式，但当前无交互界面可确认操作（${summary}），已安全拦截。`,
      };
    }

    const approved = await ctx.ui.confirm(
      `确认执行：${toolName}`,
      `当前授权模式为「标准确认」，Agent 请求执行以下操作：\n\n${summary}\n\n是否允许本次执行？`,
      { blockedKind: "permission" },
    );
    if (!approved) {
      return {
        block: true,
        reason: `用户拒绝了本次 ${toolName} 操作（标准确认模式）。请调整方案或向用户说明下一步。`,
      };
    }
    rememberApproved((event as { toolCallId?: unknown }).toolCallId);
    return undefined;
  });
}
