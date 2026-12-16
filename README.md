# 希望你一夜暴富

V6.1 支持双色球和超级大乐透。点击页头彩种按钮切换，走势图、统计、模型筛选、回测和前瞻登记随当前数据集切换。

[V6.1 研究诊断中心](docs/V6.1-研究诊断中心.md) · [打开本机诊断](https://rich.xxcfun.cn/#/dashboard?panel=diagnostics) · [双色球诊断](docs/reports/v6.1-ssq-2026144.json) · [大乐透诊断](docs/reports/v6.1-dlt-26143.json)

[V6.0 研究驾驶舱与简报](docs/V6.0-研究驾驶舱.md) · [打开本机驾驶舱](https://rich.xxcfun.cn/#/dashboard) · [界面预览](docs/screenshots/dashboard-v6.png)

[V5.4 统一统计验证](docs/V5.4-统一回测与统计验证.md) · [打开本机报告](https://rich.xxcfun.cn/#/lab/validation) · [双色球统计报告](docs/reports/v5.4-ssq-2026144.json) · [大乐透统计报告](docs/reports/v5.4-dlt-26143.json)

[V5.3 模型训练中心](docs/V5.3-模型训练中心.md) · [双色球训练对照](docs/reports/v5.3-ssq-2026144.json) · [大乐透训练对照](docs/reports/v5.3-dlt-26143.json)

[V5.2 特征工程中心](docs/V5.2-特征工程中心.md) · [双色球实验](docs/reports/v5.2-ssq-2026144.json) · [大乐透实验](docs/reports/v5.2-dlt-26143.json)

[V5.1 任务中心、双训练与备份恢复](docs/V5.1-稳定性与自动化.md) · [V5.0 智能模型研究中心](docs/V5.0-智能模型研究中心.md) · [本机实验室](https://rich.xxcfun.cn/#/lab) · [双色球首版](docs/reports/v5-ssq-2026144.json) · [大乐透首版](docs/reports/v5-dlt-26143.json)

| 彩种 | 只读历史库 | 截至 | 操作说明 |
| --- | --- | --- | --- |
| 双色球 | 2003001–2026144，3,541 期 | 2026-12-15 | [历史数据说明](docs/V2.0-历史库与回测.md)，早期 7 期日期有分歧 |
| 大乐透 | 07001–26143，2,961 期 | 2026-12-14 | [大乐透开发与验收](docs/V4.0-大乐透.md) · [历史 CSV](src/data/dlt.csv) · [前瞻主方案](docs/reports/dlt-forward-lock.json) |

[V4 自动评估与样本外验证](docs/V4.0-自动评估与样本外验证.md) · [双色球前瞻主方案](docs/reports/forward-lock.json) · [历史复验](docs/reports/evaluation-2026143.json) · [逐期明细](docs/reports/evaluation-2026143.csv)

[V3 策略研究与验证](docs/V3.0-策略研究.md) · [八模型对比数据](docs/reports/V3-comparison.json) · [数据来源与回测验收](docs/V2.0-历史库与回测.md) · [真实数据 CSV](src/data/ssq.csv) · [回测截图](docs/screenshots/backtest.png) · [V1 验收记录](docs/V1.0-验收记录.md)

[双色球机器学习报告](docs/reports/ml-ssq-2026144.json) · [大乐透机器学习报告](docs/reports/ml-dlt-26143.json)

## 运行与部署

前端域名为 [rich.xxcfun.cn](https://rich.xxcfun.cn)。Vercel 按 [vercel.json](vercel.json) 配置 API 域名，浏览器直接请求 `https://api.rich.xxcfun.cn`。FastAPI 源码和依赖位于平级目录 `../rich-backend`。本地联调时先启动平级项目的 API，再运行 `npm run dev -- --mode api`。

已用 Node.js 24.19.0、npm 11.17.0 验证。在项目根目录执行以下命令，访问终端中 Vite 输出的本地地址。

```sh
npm ci
npm run dev
```

生产构建与本机预览使用以下命令。

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4182
```

静态部署时将 `dist/` 中的全部内容复制到站点目录，使用 HTTPS 服务。采用相对资源路径和 hash 路由，不需要接口服务或路由重写。请通过 HTTP 服务访问，不支持直接双击 HTML 文件。

## 自动评估

打开“实验室 → 自动评估与样本外验证”。默认比较 24 组配置，先按时间分成 4 段验证，再用选出的一组复验末尾 200 期。已查看的历史仅供探索。2026-12-15 已单独登记前瞻主方案，等待登记日之后的 200 期新开奖。

- `npm run evaluate` 运行默认历史复验，按截止期保存或核对锁定文件、JSON 报告和 CSV 明细。
- `npm run evaluate:forward` 核验项目主方案。样本不足时仅显示进度，收齐后保存报告。

以上命令默认操作双色球。大乐透分别使用 `npm run evaluate:dlt`、`npm run evaluate:forward:dlt`，生成的文件独立保存在 `docs/reports/dlt-*`。

## 数据与备份

- 首次打开默认显示双色球历史库。可在实验室切换数据集或载入 6 期虚构演示数据。通过对应彩种的数据更新命令校验并更新历史源文件，重新构建生效。真实文件可从实验室选定个人库后导入。手动上传的文件由用户选择目标库，请先核对库名。
- 支持 UTF-8 CSV 或 JSON，最大 5 MiB、50,000 条。先查看新增、跳过、警告和冲突，再确认提交。日期异常时用期号查询。详见[双色球文件格式](docs/04-数据结构设计.md)和[大乐透文件格式](docs/V4.0-大乐透.md)。
- IndexedDB 按浏览器配置、协议、主机和端口隔离。开发地址和预览地址通常不共享数据。清理站点、换端口、换设备或换浏览器前，在“实验室 → 数据备份”导出，再到目标地址的新库导入。请保留原始文件。
- 当前库支持追加和去重。若原库已有错误记录，请导出、核对修正后导入新建空库。没有上传或云端恢复功能。

## 验证

```sh
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npm run test:e2e
```

浏览器测试默认使用系统 Chrome 和隔离的临时配置。测试自动启动或复用 127.0.0.1:4182 的预览，请确保该端口上运行的是当前版本。首次加载图表需要浏览器支持 IndexedDB、Web Worker 与原生 dialog。

## 阅读导航

| 文档 | 解决的问题 |
| --- | --- |
| [01 产品需求文档](docs/01-产品需求文档.md) | 给谁用、首版交付什么、如何验收 |
| [02 技术架构设计](docs/02-技术架构设计.md) | 模块怎样拆分、数据怎样流转、计算放在哪里 |
| [03 UI设计规范](docs/03-UI设计规范.md) | 各页面展示什么、移动端如何操作、异常如何呈现 |
| [04 数据结构设计](docs/04-数据结构设计.md) | 文件格式、校验与冲突规则、本地存储和版本管理 |
| [05 统计学算法设计](docs/05-统计学算法设计.md) | 窗口、遗漏、冷热、结构及统计检验如何计算 |
| [06 预测模型设计](docs/06-预测模型设计.md) | 模型如何接入、评分、生成组合和记录实验 |
| [07 历史回测设计](docs/07-历史回测设计.md) | 怎样隔离未来信息、构造对照、评估样本外效果 |
| [08 开发任务清单](docs/08-开发任务清单.md) | 从哪里开工、任务依赖、测试与发布条件 |

## 第一条验收路径

1. 打开实验室，新建一个类型为“演示库”的空数据集。
2. 在新库中导入 [CSV 样例](docs/examples/ssq-demo.csv)，再导入等价的 [JSON 样例](docs/examples/ssq-demo.json)。两份文件都是虚构的六期数据，重复导入后仍应只有六期。
3. 将截止期设为 `2000005`，选择最近三期，点开红球 08。应显示出现 1 次、频率 33.33%、当前遗漏 2 期。第六期已存在于数据库中，不能影响本次查询。
4. 切换到 `2000006`，仍选最近三期。红球 08 的当前遗漏应变为 0，最新一期红球和值为 85。

首版不接入购买、支付或自动投注。评分用于比较模型输出，不能当作中奖概率。若没有稳定的样本外证据，报告应明确写出“未发现优于随机基准的证据”。
