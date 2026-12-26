// starter-slice1/extensions/permission-mode/toolKind.ts
// Decides whether a tool call can change something. Unknown tools count as changing, so a miss costs a question, not a file.

import type { ToolInfo } from "@earendil-works/pi-coding-agent";

type ToolHints = Partial<Pick<ToolInfo, "annotations" | "namespace">>;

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
  "request_human_intervention",
  "orch_sync_tasks",
  "tool_search",
  "mcp_status",
  "bg_list",
  "bg_status",
  "bg_output",
  "bg_logs",
  "bg_wait",
  "yield_to_subsessions",
  "check_subsession",
  "list_subsessions",
  "read_subsession",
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
  "checkpoint_restore",
  "spawn_session",
  "spawn_subsession",
  "dispatch_relay",
  "send_session_message",
  "subagent",
]);

const READ_VERBS = new Set(
  "get list read view show find search grep inspect describe status health check ping info query fetch lookup count".split(" "),
);
const CHANGE_WORDS = new Set(
  (
    "write create delete remove update set reset edit modify patch put post send run exec execute eval start stop kill restart restore " +
    "install uninstall move rename save apply commit push merge click press drag submit cancel clear drop insert add replace toggle " +
    "enable disable spawn dispatch upload launch checkout checkin approve grant revoke publish deploy"
  ).split(" "),
);

function words(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** The tool's own words, without the MCP server part (`mcp_dsh_cua_cua_get_api` and `mcp__dsh-cua__cua_get_api` both give get, api). */
function actionWords(name: string, hints: ToolHints | undefined): string[] {
  const all = words(name);
  const server = hints?.namespace ? words(hints.namespace.name) : name.includes("__") ? words(name.slice(0, name.lastIndexOf("__"))) : [];
  let i = 0;
  while (i < server.length && all[i] === server[i]) i += 1;
  if (i < server.length) return all; // The name does not start with its server; judge all of it.
  while (i < all.length && server.includes(all[i])) i += 1; // Tools often repeat the server's name: dsh-cua / cua_reset.
  return all.slice(i);
}

export function isMutatingTool(toolName: string, hints?: ToolHints): boolean {
  const name = toolName.trim();
  if (READ_ONLY_TOOLS.has(name)) return false;
  if (MUTATING_TOOLS.has(name)) return true;
  if (hints?.annotations?.readOnlyHint === false) return true;
  const own = actionWords(name, hints);
  if (own.some((word) => CHANGE_WORDS.has(word))) return true;
  if (hints?.annotations?.readOnlyHint === true) return false;
  return !READ_VERBS.has(own[0] ?? "");
}
