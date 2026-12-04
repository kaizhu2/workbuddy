# GLOBAL MACRO DESK · 全球宏观看板

面向 A 股 / 港股 / 美股深度研究的宏观决策层。线上地址：<https://kaizhu2.github.io/workbuddy/macro/>

## 结构

```
macro/
├── index.html            八个分页：总览 / 中国 / 美国 / 汇率·大宗 / 传导·交易 / 债券 / 股票 / 日历
├── styles.css            视觉体系（与 HK Research Desk 一致：浅色卡片、红涨绿跌、tabular-nums）
├── app.js                渲染 + 自绘 SVG 图表 + 规则引擎（数据变化 → 中间变量 → 资产定价）
├── data.json             宏观快照（由 fetch_data.py 生成，页面首屏读取）
└── scripts/
    ├── fetch_data.py     数据构建主脚本（无需任何 API Key）
    ├── fetch_cn.py       中国宏观（AKShare — 统计局 / 中债 / LPR）
    ├── fetch_markets.py  汇率与大宗 + 系统化回测
    ├── fetch_bonds.py    债券页（期限溢价 / 水位计 / 拍卖 / TIC / 久期组合回测）
    ├── fetch_stocks.py   股票页（CAPE / 风险溢价 / 两融 / 指数组合回测）
    ├── fetch_calendar.py 中美宏观日历
    └── macro-data.yml    定时刷新模板（复制到 .github/workflows/ 即可启用）
```

## 数据源

| 来源 | 内容 | 方式 |
|---|---|---|
| FRED `fredgraph.csv` | 50 条美国宏观序列（利率 / 通胀 / 增长 / 就业 / 流动性 / 信用） | 服务端抓取，写入 data.json |
| 腾讯行情 `qt.gtimg.cn` | A 股 / 港股 / 美股指数、商品、个股实时报价（36 个标的） | 浏览器脚本注入（无跨域限制），90 秒自动刷新 |
| 腾讯 K 线 `web.ifzq.gtimg.cn` | 指数日线（20 日动量、迷你走势） | 服务端抓取 |
| 中国货币网 CFETS | 人民币中间价（被限流时回落到 ECB 参考汇率） | 服务端抓取 |
| Frankfurter / ECB | 交叉汇率，按 DXY 官方公式合成美元指数 | 服务端抓取 |
| FRED（SP500 / NASDAQ100 / DJIA） | 美股指数 10 年日频（股票页走势与回测） | 服务端抓取（curl 降级） |
| shillerdata.com | Shiller 官方 ie_data.xls：CAPE 与 GS10（月度） | 服务端抓取 |
| AKShare（新浪 / 乐咕 / 中证金融） | A股港股指数全历史、全A 中位 PE、沪深300 PE、两融余额 | 服务端抓取 |

> FRED 的 CSV 端点对浏览器 UA 会挂起连接，脚本里使用独立 session；ISM PMI 自 2016 年起不再免费开放，
> 因此用纽约 / 费城 / 达拉斯联储制造业指数、CFNAI、WEI 作为等价景气替代（页面上已注明）。

## 本地构建

```bash
pip install requests
python macro/scripts/fetch_data.py --out macro/data.json
python -m http.server 8000        # 然后访问 /macro/
```

## 自动刷新（每 30 分钟）

把 `scripts/macro-data.yml` 复制到仓库根目录的 `.github/workflows/macro-data.yml` 并提交。
需要 token 具备 `workflow` scope（或直接在 GitHub 网页端新建该文件）。

## 传导引擎

`app.js` 中的 `rules(ctx)` 是一组可读的规则：每条规则读取当前读数与 20 日变化，
输出「数据变化 → 中间变量 → 资产定价」三跳链条、方向、触发条件、失效条件与强度评分，
再按 `强度 × 严重度权重` 排序。阈值全部写在规则里，可直接改。
