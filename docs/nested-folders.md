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

## 跟随上游更新

```bash
git fetch upstream
git rebase upstream/main          # 冲突若落在 dist/：一律先取上游版本，再本地重建
npx --yes pnpm@8 run build-only   # 重建前端产物
go build ./... && go test ./api/... ./models/...   # 回归
git push --force-with-lease origin feat/nested-folders
```

每次同步后在 fork 打 tag（如 `sync-v2.40+bob1`），回滚只需切回上一个 tag。
