// starter-slice1/extensions/permission-mode/toolKind.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { isMutatingTool } from "./toolKind.ts";

const cua = { namespace: { name: "mcp_dsh_cua" } };

test("只读工具", () => {
  for (const name of ["read", "bg_status", "mcp_status", "read_subsession", "get_weather", "listFiles", "mcp__docs__search_pages"]) {
    assert.equal(isMutatingTool(name), false, name);
  }
  assert.equal(isMutatingTool("mcp_dsh_cua_read_screen", cua), false);
  assert.equal(isMutatingTool("mcp_dsh_cua_cua_get_api_reference", cua), false);
  assert.equal(isMutatingTool("frobnicate", { annotations: { readOnlyHint: true } }), false);
});

test("会改东西的工具，和看不出来的工具", () => {
  for (const name of [
    "write", "checkpoint_restore", "spawn_session", "codemode", "checkout_branch", "getAndDelete", "listen_start", "information_reset",
    "infobox_write", "get_and_reset_state", "frobnicate", "mcp_find_frobnicate", "mcp__get__frobnicate", "",
  ]) {
    assert.equal(isMutatingTool(name), true, name);
  }
  assert.equal(isMutatingTool("mcp_dsh_cua_cua_run_code", cua), true);
  assert.equal(isMutatingTool("mcp_dsh_cua_cua_reset", cua), true);
  assert.equal(isMutatingTool("get_x", { annotations: { readOnlyHint: false } }), true);
  assert.equal(isMutatingTool("delete_x", { annotations: { readOnlyHint: true } }), true, "声明只读但名字是删除，按会改处理");
  assert.equal(isMutatingTool("get_items", { namespace: { name: "mcp_other" } }), false);
});
