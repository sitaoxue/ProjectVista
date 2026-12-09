# 项目全流程 · ProjectVista

## 工程与本地入口

在当前工程根目录操作。前端使用 Vue、TypeScript、Vite 和 Element Plus。完整业务联调默认用 Node.js 本地模拟 API，Spring Boot、MyBatis 和 MySQL 用于认证、项目、成员、用户管理及 Word 和文字资料。所有前端业务请求经本地同源 `/api` 代理。

从根目录执行 `source ./dev-env.sh`，在两个终端分别执行 `pnpm --dir frontend dev:api` 和 `pnpm --dir frontend dev`。Web 监听 `127.0.0.1:3100`，API 监听 `127.0.0.1:3101`，本地 Docker MySQL 映射至 `127.0.0.1:3307`。数据卷、模拟工作区和上传文件用于持续的本地开发。完整启动、演示账号和测试说明见 README。

## 修改和验证

后台弹窗、抽屉和确认框共享 `frontend/src/controls.css`，继续使用现有 Element Plus 组件、表单提交及关闭逻辑。页面动作使用共享按钮状态，导航入口保留链接语义。使用 PC 浏览器验收正常和窄桌面窗口。

运行 `pnpm --dir frontend typecheck` 和 `pnpm --dir frontend build` 验证前端。Java 联调使用 `backend/mvnw` 和本地 MySQL。保留业务资料预览与下载、Word/Excel/SQL 导出、迁移源码和本地测试。凭据由本地 `.env` 提供。

## 华为云发布

用户明确要求发布时，使用 SSH 别名 `Huawei-Cloud`（`110.41.4.56:22`）和既有 `projectvista-publish` 账号。从根目录执行 `deploy/release.sh status`、`deploy/release.sh stage VERSION`、`deploy/release.sh activate VERSION` 和 `deploy/release.sh verify`。`stage` 以正式数据模式构建、校验并暂存同版本的前后端。后端版本位于 `/opt/projectvista/releases/`，当前入口为 `/opt/projectvista/projectvista.jar`。前端版本位于 `/var/www/projectvista-releases/`，当前入口为 `/var/www/projectvista-live`。继续使用 `/var/lib/projectvista/uploads/` 持久化资料，服务由 Nginx、`projectvista.service` 和 `/etc/projectvista.env` 管理。

有新迁移时先在本地 MySQL 用历史数据验收。根用户认证后，在暂存与激活之间运行 `ssh -S /tmp/projectvista-huawei-ssh/control -o BatchMode=yes -o StrictHostKeyChecking=yes Huawei-Cloud '/bin/bash -s -- VERSION' < deploy/migrate.sh`。脚本先保存正式库备份，再执行 Flyway 迁移。激活前检查旧版本与当前表结构兼容，如需恢复应用则使用 `deploy/release.sh rollback PREVIOUS_VERSION`。正式演示账号使用独立项目的查看成员权限，本地种子由模拟服务加载。

在 Mac 直连公网 `http://110.41.4.56/`，检查首页、登录页、构建静态资源和 `/api/meta`，并检查匿名会话响应。当前公网为 HTTP。正式登录和业务验收使用 SSH 隧道 `ssh -N -L 127.0.0.1:13100:127.0.0.1:3100 Huawei-Cloud`，访问 `http://127.0.0.1:13100/login`。
