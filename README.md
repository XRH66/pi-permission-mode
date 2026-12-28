> **本仓库已停止更新，11 个扩展合并到了 [oxherd-extensions](https://github.com/XRH66/oxherd-extensions)。** 换过去要先卸掉这个，否则会加载两遍：
>
> ```bash
> pi remove git:github.com/XRH66/pi-permission-mode
> pi install git:github.com/XRH66/oxherd-extensions
> ```
>
> 只想用其中几个，见[新仓库的说明](https://github.com/XRH66/oxherd-extensions#只用其中几个)。
>
> This repository is archived. Development continues in [oxherd-extensions](https://github.com/XRH66/oxherd-extensions).

# pi-permission-mode

> 按会话切换执行权限（只读 / 逐次确认 / 放行），并提供先规划后动手的计划模式。
>
> Session-scoped permission modes (readonly / confirm / full) and a plan mode for Pi.

## 功能

- `/perm [readonly | confirm | full]`：
  - `readonly`：拦下写文件、改文件、shell 命令、后台任务和会改动东西的 MCP 工具，只留读取、搜索和规划类工具；`codemode` 脚本可以跑，脚本里的每一步单独检查；
  - `confirm`：只读工具自动放行，其余先弹窗问用户。别的开关本来就会拦的直接拦下，不弹窗；批准过的 `codemode` 脚本，里面的写入和命令不再逐个问；
  - `full`（默认）：工作区内的操作直接执行。
- `/plan`：进入只读规划模式，模型先调研并用 `submit_plan` 工具提交方案，用户批准后才解锁编辑。
- 模式写进会话记录，恢复会话、回到更早的消息、分叉时都保持；切换不消耗模型 token。

## 在 Oxherd 里

必带。不带它时，写文件和跑命令都直接放行，没有只读和逐次确认。

## 安装

```bash
pi install git:github.com/XRH66/pi-permission-mode
```

更新：`pi update git:github.com/XRH66/pi-permission-mode`。改动见 [CHANGELOG.md](CHANGELOG.md)。

需要 Pi（`@earendil-works/pi-coding-agent`）1.10 或更高版本。在 Windows 11 x64 上开发与测试。

## 开发与测试

用 Node.js 24 自带的测试运行器（直接运行 TypeScript，无需安装依赖）：

```bash
npm test
```

## 许可证

[MIT](LICENSE) © 2026 XRH66
