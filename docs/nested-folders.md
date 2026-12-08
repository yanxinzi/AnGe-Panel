# 多层级目录（本 fork 自研功能）

> 上游不打算支持二级目录（见上游 issue #7 作者回复），因此本功能**只存在于本 fork**，不向原项目提 PR。
> 分支：`feat/nested-folders`（从 `upstream/main` 出发，永远不 merge，只 rebase）。

## 功能范围

- **首页（网站导航）**：目录可嵌套，最多 **3 层**。父目录内以「文件夹图块」展示子目录，图块带缩略预览（1 个 / 4 个 / 9 个图标，超过 9 个在右上角显示总数角标）；点击图块在**图块所在行下方整行跨列**就地展开，折叠动画与一级目录共用同一实现。
- **首页（网页收藏）**：分组内的子目录以卡片形式列出，保证嵌套内容可见。
- **搜索**：覆盖子目录内的条目；命中路径自动展开（仅当前视图，不写入本地折叠记忆），展开区顶部显示面包屑（如 `人工智慧 › AI 工具 › 国内大模型`）。
- **分组管理**：每行新增「所属上级目录」下拉，可把目录挂到任意合规上级；同分类、排除自身与其子孙、嵌套后不超过 3 层。
- **书签导入**：Safari / Chrome / Edge 导出的收藏夹**保留原始目录层级**（最多 3 层，更深层级合并进第 3 层，浏览器顶层容器如「书签栏」仍会被剥离）；去重从「全局按域名」改为「同一目录内按完整链接」。
- **备份包**：导出/导入 .zip 时按 parentId 递归导出与还原子目录。

## 明确不做（第一版）

- 拖拽缩进、跨层拖拽排序（首页拖拽仍只作用于顶级目录）。
- 超过 3 层的目录。
- 浏览器扩展包相关改动。

## 数据模型与错误码

- `item_icon_group.parent_id`：`0` = 顶级；`AutoMigrate` 自动加列，存量数据全为 `0`，无损。
- 错误码：`1203` 嵌套超过 3 层、`1204` 挂到自身/子孙、`1205` 父目录不存在或跨分类。三语 `apiErrorCode` 均已登记。

## 本地构建（必须）

Dockerfile 只执行 `go build`，前端产物由 `dist/` 提供，**因此改前端后必须先构建前端再构建镜像**：

```bash
# 工具链：Node 22 + pnpm 8（本仓 lockfileVersion=6.0，pnpm 11 读不了）+ Go 1.23
npx --yes pnpm@8 install --no-frozen-lockfile   # lockfile 与 package.json 有历史不一致，首次需 no-frozen
npx --yes pnpm@8 run type-check
npx --yes pnpm@8 run build-only                  # 产出 dist/
go build -o ange-panel ./main.go                  # 二进制内嵌 dist
```

本机自测（不碰线上数据目录）：

```bash
./ange-panel -port 3010 -data-dir /tmp/ange-dev-data -web-dir ./dist
```

`-web-dir` 让后端直接读外部 `dist/`，改前端只需重跑 `build-only` 再刷新页面，**不必重编二进制**。

## Docker

```bash
docker build -t ange-panel:nested .
docker run -d --name ange-panel -p 3005:3005 -v <你的数据目录>:/data ange-panel:nested
```

## 已知问题（2026-12-08 记录，暂不修）

**子目录「收起」动画在真机上卡顿；同页面的一级目录收起不卡、子目录展开也不卡。**

- 复现：PC 浏览器访问部署实例（容器 `3011`），展开任意子目录后收起 → 掉帧；**只有 1–3 个网站的小目录同样卡**（窗口调小也卡）。
- 已排除（CDP `Performance.getMetrics` + `longtask` 差分，不受合成器节流影响）：
  - 与图标数量无关：60 项 / 1 项子目录的脚本与布局成本基本相同（132ms / 53ms 任务时间，20 / 17 次布局）。
  - 与一级目录对比：一级目录收起反而更重（27 次布局、28 次样式重算、112ms），却不卡。
  - 无 >50ms 长任务 → 不是 Vue 响应式或重排问题。
  - 已把动画元素 CSS 对齐一级目录（移除 `contain: layout paint`、`overflow: hidden`、内层 `contain: layout`），并在动画期把内层内容（尺寸不变）提升为独立合成层 → 问题依旧。
- 结论：与脚本/重排/业务逻辑无关，剩余嫌疑集中在「元素高度逐帧收缩 + `clip-path` 裁剪」时的**绘制/光栅化路径**，且只出现在这种「嵌套在宫格内、整行跨列的展开区」上。真机具体瓶颈未定位——本机 harness 量不到 Paint/Raster 时长（`Tracing` 域被拦、帧率被宿主机合成器节流）。
- 若要修，候选方向（性价比排序）：
  1. 收起改为「布局不动、只裁剪」：动画期锁定展开区高度，用 `clip-path` 做收缩（可交合成器），动画结束后一次性移除高度（代价：下方元素在动画末尾一次性上移）。
  2. 内容随淡出提前 `visibility: hidden` / `content-visibility: hidden`，削掉后半段绘制。
  3. 展开区脱离宫格（改成区块级容器），排除 grid item 高度动画的组合。
  4. 在真机 devtools Performance 面板录一次收起，确认落在 Layout / Paint / Composite 哪一段。

## 跟随上游更新

```bash
git fetch upstream
git rebase upstream/main          # 冲突若落在 dist/：一律先取上游版本，再本地重建
npx --yes pnpm@8 run build-only   # 重建前端产物
go build ./... && go test ./api/... ./models/...   # 回归
git push --force-with-lease origin feat/nested-folders
```

每次同步后在 fork 打 tag（如 `sync-v2.40+bob1`），回滚只需切回上一个 tag。

## 改成私有仓库（GitHub）

官方事实：**公开仓库的 fork 永远是公开的，不能单独把 fork 改成 private**（GitHub 文档原话 "You cannot change the visibility of a fork by itself"、"Public repository forks are public"）。两条路：

### 方案 A：脱离 fork 关系 → 再改私有（保留全部提交历史，推荐）

前提（官方限制）：fork 是公开的、小于 1GB、没有子 fork。

1. 仓库页 → **Settings** → General → 最下方 **Danger Zone** → **Leave fork network** → 勾选确认。
   - issues / PR / wiki / star / watcher / 子 fork 不保留，**git 提交历史完整保留**；此操作**不可逆**（不能再回到 fork 网络）。
2. 同一页 Danger Zone → **Change repository visibility** → **Make private**。
3. 本地或 NAS 继续用原来的 remote 推拉（SSH 已配好）；`upstream` 指向公开上游，仍可 `git fetch upstream` 跟随更新，不受影响。

若按钮不可用（仓库 >1GB 或有子 fork），走方案 B，或联系 GitHub Support 协助脱离。

### 方案 B：推到新建的私有仓库（最彻底）

```bash
git clone --mirror https://github.com/yanxinzi/AnGe-Panel.git ange-mirror.git
cd ange-mirror.git
git remote set-url --push origin git@github.com:<你的账号>/<新私有仓库>.git   # 先在网页建好 private 空仓库
git push --mirror
# 确认新仓库里 feat/nested-folders、nested-folders-v1/v2、dist/ 都在，再删除公开的那份
```

## 本地构建环境备忘

- 无 root 环境：Go 直接解压到任意目录即可（本机曾用 `~/.hermes/cache/scratch/goroot/go`，Go 1.23.4），构建时需设 `GOROOT` / `PATH` / `GOPATH` / `GOMODCACHE` 且 `CGO_ENABLED=0`。
- Node 22 + **pnpm 8**（`npx --yes pnpm@8 ...`），首次 `install --no-frozen-lockfile`。
- 自动化验证可复用：CDP 渲染指标差分（`Performance.getMetrics` + `longtask`）判卡顿归属、`Input.dispatchMouseEvent` 驱动右键菜单、几何 rect 逐值对比防 CSS 回归。
