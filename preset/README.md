# dsh-learning-mode

「学习模式」agent 预设。它做两件事：

1. 把 `$DSH_HOME/data/learning-board/persona.md` 注入**系统提示**（不是用户消息），只对用这个预设创建的会话生效；
2. 按会话的工作区匹配 `roster.json` 里的课程，把该课程的补充设定追加在人设之后。

## 安装

```bash
plugin_manager action=install_bundle target=<repo>/preset
```

装完在「新建会话」的预设选择器里会出现「学习模式」。学习板块（`../plugin`）创建课堂会话时会自动用它。

## 为什么用 subpath 导出而不是子包

本地 bundle 以 `link:` 依赖装进 profile，pnpm 不会安装它 `file:` 声明的子依赖，所以 persona 插件以**本包的子路径导出**（`dsh-learning-mode/persona`）供预设引用——这样一次安装即可解析，不需要第二个包。

## 行为

- 每次组装提示时读 `persona.md`，按 mtime + size 缓存；
- 按 `session.header.cwd` 匹配课程的 `workspace`（前缀匹配），命中则追加 `# 本课程补充设定`；
- 文件缺失、读取失败、JSON 损坏 → 返回空串，会话照常启动，绝不因为人设读不到而起不来。

## 改人设

直接改 `$DSH_HOME/data/learning-board/persona.md`，或者在「学习板块 → 学习人设」里编辑。**下一轮对话**生效，不用重启、不用重装。
