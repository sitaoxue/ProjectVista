# ProjectVista 本地开发环境

项目目录为 `/Users/xuesitao/Documents/ChatGPT/ProjectVista`。本地开发环境包含 Java、Node.js、pnpm、Docker 和 MySQL。前端登录与注册页位于 `frontend/`。

## 启动 Web 和本地 API

前端使用 Vue `3.5.47`、TypeScript `6.0.3`、Vite `8.4.1`、Element Plus `2.14.9` 和 Vue Router `5.6.1`。依赖就绪后，从项目根目录打开两个终端：

```sh
# 终端一 · API
source ./dev-env.sh
pnpm --dir frontend dev:api
```

```sh
# 终端二 · Web
source ./dev-env.sh
pnpm --dir frontend dev
```

打开 [本地登录页](http://127.0.0.1:3100/login)。Web 和 API 分别绑定 `127.0.0.1:3100` 和 `127.0.0.1:3101`，在对应终端按 `Ctrl+C` 停止。若需要重新安装前端依赖，可执行 `pnpm --dir frontend --store-dir "$PWD/.tools/projectvista-pnpm-store" install --frozen-lockfile`。

| 页面 | 路径 |
| --- | --- |
| 项目列表 | `/projects` |
| 项目概览 | `/projects/:projectId/overview` |
| 需求资料 | `/projects/:projectId/materials` |
| 需求工作台 | `/projects/:projectId/requirements` |
| 数仓设计列表 | `/projects/:projectId/warehouse` |
| 设计输入 | `/projects/:projectId/warehouse/:designId/input` |
| 数仓工作台 | `/projects/:projectId/warehouse/:designId/workbench` |
| 检查与导出 | `/projects/:projectId/warehouse/:designId/export` |
| 交付文档 | `/projects/:projectId/documents` |
| 上线报告 | `/projects/production-daily/documents/daily-release` |
| 交接文档 | `/projects/production-daily/documents/daily-handover` |
| 验收单 | `/projects/production-daily/documents/daily-acceptance` |
| 报价评估 | `/projects/:projectId/quotes` |
| 工时与成本 | `/projects/:projectId/time` |
| 项目成员 | `/projects/:projectId/members` |
| 用户管理 | `/users` |

「生产工单日报」的 `projectId` 是 `production-daily`。登录成功后跳到项目列表，未登录直达后台时先进入登录。主页 `/` 沿用原有登录跳转。

## 数仓设计

登录后进入「生产工单日报 → 数仓设计」。可打开样例 `work-order-demo`，也可新建方案、带入 `V1.0`、填写「日期 + 工厂 + 产线」，再点「填入工单示例 DDL」。本地演示生成会使用实际输入和源表字段生成 ODS、DIM、DWD、DWS、ADS 草案。确认应用后，可修改模型、维护多来源字段映射、查看血缘，再运行版本检查。检查通过后可在同一页下载目标引擎 SQL 和 Excel 数据字典。Excel 写入需要本机 Python 的 `openpyxl`。生成的 SQL 只供查看和下载。

设计、需求版本引用、模型、映射、表依赖和检查版本由同一个本地 API 持久化。项目负责人和编辑成员可修改，查看成员可查看及下载已通过检查的版本。数仓、资料、交付和管理功能使用 Node.js 本地模拟 API。MySQL 也是数仓设计支持的 SQL 导出目标。

## 交付文档、报价和工时

使用演示项目「生产工单日报」打开 V0.3 样例。项目负责人可确认文档，编辑成员可生成、编辑和提交，查看成员可打开历史快照并下载已保存内容。生成会先预览候选正文，保存和状态变更会留下可读的版本。引用保留项目内的来源 ID 和版本，已完成检查的数仓版本可作为数据字典来源。Word 下载使用本机 Python 的 `python-docx`。

报价样例为 20 人天和 40,000 元未税报价。工时样例为计划 160 小时、登记 96 小时、人工成本预算 24,000 元、实际人工成本 14,400 元。报价与工时采用十进制输入，金额按行四舍五入至分，再求合计。工时页面顶部显示项目总量，明细合计和 Excel 下载使用完整筛选结果。三个模块均按项目持久化在本地模拟 API 的工作区文件中。

## 数据模式和演示

开发默认使用本地模拟 API，顶栏显示「本地模拟」。模拟项目、人员、成员角色、资料、解析结果、需求、问题和版本持久化在 `.tools/workspace-data/workspace.json`，上传原件位于同目录的 `files/`。会话使用 HttpOnly Cookie，刷新保留会话，API 重启后需重新登录。密码在服务端以加盐摘要保存，操作记录中无密码。

| 用途 | 登录账号 |
| --- | --- |
| 管理员及演示项目负责人 | `zhouning`、`demo`、`demo@projectvista.test` 或系统号码 `SYS-zhouning`，也可点击「填入演示账号」 |
| 演示项目编辑成员 | `chenjia` 或 `xuzhou` |
| 演示项目查看成员 | `linyue` |

上述测试账号的演示密码均为 `VistaDemo!2026`。本地模拟服务补充 30 个固定 ID 的虚构项目，覆盖项目类型、阶段、状态、成员角色与分页。注册和管理员新增测试账号时填写唯一的手机号，成员权限由项目负责人分配。用 `network-error` 登录或用 `network-error@projectvista.test` 注册可模拟认证服务异常。用 `demo@projectvista.test` 的大小写变体注册可触发邮箱查重。

DOCX、XLSX、PDF 的文本提取使用本机 Python 的 `python-docx`、`openpyxl`、`pypdf`。Word 版式预览通过 LibreOffice Writer 转 PDF，在本机需能运行 `soffice` 并安装中文字体。模拟 API 可用 `PROJECTVISTA_SOFFICE` 指定其可执行文件，Java API 对应配置为 `projectvista.soffice`。PDF 使用 `pypdfium2` 和 Pillow 按页渲染。XLSX 可切换工作表，在线显示每张表的前 200 行和 50 列，并保留公式文本。可另行下载原件。示例原件使用 `reportlab`。默认优先使用本机 Codex 随附的 Python，也可通过 `PROJECTVISTA_PYTHON` 指定含这些依赖的环境。录入包含 `模拟分析失败` 的文字资料后，首次分析会失败，点击重试可继续流程。再次分析同一出处保留已有需求及人工修改。

本地 Vite 开发服务把同源 `/api` 代理到 `http://127.0.0.1:3101`。构建预览也沿用该代理。

```sh
pnpm --dir frontend typecheck
pnpm --dir frontend build
```

## 本地 Java API 联调

Spring Boot API 已实现注册登录、项目创建与保存读取、项目成员、用户管理以及 Word 和文字资料。先启动下文的本地 MySQL，再停止占用 3101 的模拟 API。以下命令使用根目录 `.env` 的本地数据库配置：

```sh
source ./dev-env.sh
backend/dev.sh migrate
backend/dev.sh start
```

另开终端，从项目根目录执行：

```sh
source ./dev-env.sh
PROJECTVISTA_DATA_MODE=real pnpm --dir frontend dev
node backend/test/smoke-core.mjs
```

接口测试会新建两个测试账号和一个示例项目。需求工作台、数仓、交付文档、报价及工时使用上文的模拟模式。Java 和模拟服务共享本地 API 端口，按联调目标择一启动。正式版本发布与回滚见 [AGENTS.md](AGENTS.md)。

## 工具链

| 工具 | 本机实测版本 |
| --- | --- |
| macOS / 芯片 | macOS `27.2.1`（`26B131`），Apple M4（`arm64`） |
| Homebrew | `6.0.9` |
| Eclipse Temurin / javac | `25.0.5.1` LTS |
| Node.js | `24.23.0` LTS |
| pnpm | `11.28.12` |
| Colima / Lima | `0.10.3` / `2.3.0` |
| Docker CLI / Engine | `29.10.0` / `29.5.2` |
| Docker Compose | `5.8.0` |
| PyMySQL | `1.2.4` |

在 zsh 或 Bash 中执行：

```sh
cd /Users/xuesitao/Documents/ChatGPT/ProjectVista
source ./dev-env.sh
java -version
javac -version
node -v
pnpm -v
docker info
docker compose version
```

Temurin、Node.js 和 pnpm 安装在项目的 `.tools/` 下。`dev-env.sh` 在当前终端中选择这些工具和项目专用的 Docker context。Colima 使用独立的 `projectvista` 配置，虚拟机状态由 Colima 管理，存放在 `~/.colima/` 下。Java 构建使用 `backend/mvnw`。

## MySQL

| 配置 | 值 |
| --- | --- |
| MySQL 服务端 | `8.4.13`（Linux ARM64） |
| 地址和端口 | `127.0.0.1:3307` |
| 数据库 | `projectvista_dev` |
| 应用用户 | `projectvista_app` |
| JDBC URL | `jdbc:mysql://127.0.0.1:3307/projectvista_dev` |
| Docker 数据卷 | `projectvista_mysql_data` |

应用和 root 的密码保存在项目根目录的 `.env`（权限 `600`）。`.env.example` 提供配置项和占位值。MySQL 在首次初始化空数据卷时读取这些账号设置。已有数据卷的密码通过 MySQL 账号管理命令更新。

如 Colima 已停止，先启动项目的 `projectvista` 配置，再启动数据库：

```sh
source ./dev-env.sh
env -u DOCKER_CONTEXT -u DOCKER_HOST colima start projectvista --activate=false
docker compose up -d --wait mysql
docker compose ps
```

在项目目录用本机 PyMySQL 客户端连接，按提示输入 `.env` 中的 `MYSQL_PASSWORD`：

```sh
PYTHONPATH="$PWD/.tools/mysql-client" python3 - <<'PY'
from getpass import getpass
import ssl
import pymysql

with pymysql.connect(
    host='127.0.0.1', port=3307, user='projectvista_app',
    password=getpass('MySQL 应用用户密码 '), database='projectvista_dev',
    ssl=ssl._create_unverified_context(),
) as connection, connection.cursor() as cursor:
    cursor.execute('SELECT VERSION(), DATABASE();')
    print(*cursor.fetchone())
PY
```

停止容器使用 `docker compose stop mysql`，数据继续保存在命名卷中。恢复服务使用 `docker compose up -d --wait mysql`。如需同时关闭项目的 Docker 虚拟机，在停止数据库后执行 `env -u DOCKER_CONTEXT -u DOCKER_HOST colima stop projectvista`。

本机验收已通过。应用用户从 Mac 连接到 `127.0.0.1:3307`，查询得到 `8.4.13` 和 `projectvista_dev`。正常停止容器并重启 Colima 后，应用用户读回了先前写入的测试记录。测试表已清理。

## 应用端口

| 用途 | 本机端口 |
| --- | --- |
| Web（前端开发服务） | `3100` |
| API（本地模拟或 Java 服务） | `3101` |
