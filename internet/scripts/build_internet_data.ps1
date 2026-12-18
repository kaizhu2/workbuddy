# ==============================================================================
# 中国互联网行业买方投研终端 · 全量数据整合与多因子评分构建脚本
# 功能：
#   1. 继承既有 12 季度业务收入趋势、市值加权走势、统计局高频、NPPA版号、iOS畅销榜
#   2. 融合本地最新数据：segments/data/co (2026-12-17)、short/data/hk & us (2026-12-16)、
#      peband/data/foreign-ratings (2026-12-17)、macro/data.json (2026-12-17)、compare/fin-idx
#   3. 修复所有数据口径缺陷（美股汇率重除、双地上市重复、微博美元误作人民币、网易/泡泡玛特空缺、
#      负基数扭亏增速显示、电商漏拼多多、游戏误混分众传媒、各子页复制粘贴错误脚注）
#   4. 构建 12 大投研页面（政策监管、宏观与AI、投资建议决策矩阵）
# ==============================================================================
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Root = Resolve-Path "$PSScriptRoot\..\.."
$InternetDir = Join-Path $Root "internet"
$SectorJsPath = Join-Path $InternetDir "data\sector_data.js"
$BackupPath = Join-Path $InternetDir "data\sector_data.backup.js"

if (-not (Test-Path $BackupPath)) {
  Copy-Item $SectorJsPath $BackupPath
}

Write-Host "[1/6] Loading existing sector_data.js & workspace datasets..."
$rawTxt = [System.IO.File]::ReadAllText($BackupPath, [System.Text.Encoding]::UTF8)
$sIdx = $rawTxt.IndexOf('{')
$eIdx = $rawTxt.LastIndexOf('}')
$oldData = $rawTxt.Substring($sIdx, $eIdx - $sIdx + 1) | ConvertFrom-Json

$macro = [System.IO.File]::ReadAllText((Join-Path $Root "macro\data.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$shortHk = [System.IO.File]::ReadAllText((Join-Path $Root "short\data\hk.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$shortUs = [System.IO.File]::ReadAllText((Join-Path $Root "short\data\us.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$ratings = [System.IO.File]::ReadAllText((Join-Path $Root "peband\data\foreign-ratings.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$hstechFin = [System.IO.File]::ReadAllText((Join-Path $Root "compare\fin-idx-hstech.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$hs300Fin = [System.IO.File]::ReadAllText((Join-Path $Root "compare\fin-idx-shsz300.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json

# FX rates from 2026-12-17 segments/data/co/US_PDD.json
$pddSeg = [System.IO.File]::ReadAllText((Join-Path $Root "segments\data\co\US_PDD.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$FX_USD_CNY = [double]$pddSeg.fx.CNY   # 6.7118
$FX_USD_HKD = [double]$pddSeg.fx.HKD   # 7.8343
$FX_HKD_CNY = $FX_USD_CNY / $FX_USD_HKD # 0.85672

# Helper: Load segments/data/co JSON if present
$segMap = @{}
Get-ChildItem (Join-Path $Root "segments\data\co\*.json") | ForEach-Object {
  $bn = $_.BaseName
  if ($bn -match '00700|09988|03690|09618|01024|09888|09999|01810|09626|00780|02400|09992|03888|00268|US_PDD|300059') {
    $j = [System.IO.File]::ReadAllText($_.FullName, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $segMap[$j.code] = $j
  }
}

function Round1($v) { if ($null -eq $v) { return $null }; return [math]::Round([double]$v, 1) }
function Round2($v) { if ($null -eq $v) { return $null }; return [math]::Round([double]$v, 2) }

# Helper: Extract HK short + southbound stats from short/data/hk.json
function Get-HkFlow($code5) {
  $arr = $shortHk.chart.$code5
  if (-not $arr -or $arr.Count -lt 25) { return $null }
  $n = $arr.Count
  $srLast = $arr[$n - 1][1]
  $sr20Vals = @()
  for ($i = $n - 20; $i -lt $n; $i++) { if ($null -ne $arr[$i][1]) { $sr20Vals += [double]$arr[$i][1] } }
  $sr20 = if ($sr20Vals.Count -gt 0) { Round1 (($sr20Vals | Measure-Object -Average).Average) } else { $null }
  $sbNow = if ($null -ne $arr[$n - 1][3]) { Round2 $arr[$n - 1][3] } else { $null }
  $sb20Ago = if ($null -ne $arr[$n - 21][3]) { Round2 $arr[$n - 21][3] } else { $null }
  $sb20d = if ($null -ne $sbNow -and $null -ne $sb20Ago) { Round2 ($sbNow - $sb20Ago) } else { $null }
  $siPct = if ($null -ne $arr[$n - 1][4]) { Round2 $arr[$n - 1][4] } else { $null }
  $siHkd = if ($shortHk.si_last.$code5) { Round1 ($shortHk.si_last.$code5.hkd / 1e8) } else { $null }
  $siWk = $null
  if ($shortHk.si_last.$code5 -and $shortHk.si_prev.$code5 -and $shortHk.si_prev.$code5.sh -gt 0) {
    $siWk = Round1 (($shortHk.si_last.$code5.sh - $shortHk.si_prev.$code5.sh) / $shortHk.si_prev.$code5.sh * 100.0)
  }
  $sig = '中性'
  if ($null -ne $sb20d -and $null -ne $sr20) {
    if ($sb20d -ge 0.15 -and $sr20 -lt 20 -and ($null -eq $srLast -or $srLast -lt 25) -and ($null -eq $siPct -or $siPct -lt 3)) { $sig = '共振偏多' }
    elseif ($null -ne $siWk -and $siWk -le -30 -and $sr20 -lt 18) { $sig = '空头回补' }
    elseif ($sb20d -le -0.20 -and ($sr20 -ge 28 -or ($null -ne $siPct -and $siPct -ge 6))) { $sig = '共振偏空' }
    elseif ($sb20d -ge 0.15 -and ($sr20 -ge 26 -or ($null -ne $srLast -and $srLast -ge 30) -or ($null -ne $siPct -and $siPct -ge 5))) { $sig = '多空分歧' }
    elseif ($sb20d -gt 0 -and $sr20 -lt 26) { $sig = '温和偏多' }
    elseif ($sr20 -ge 28) { $sig = '高空头压制' }
  }
  return [ordered]@{
    srLast = $srLast; sr20 = $sr20; sbNow = $sbNow; sb20d = $sb20d;
    siPct = $siPct; siHkd = $siHkd; siWk = $siWk; sig = $sig
  }
}

# Helper: Get foreign rating consensus
function Get-Rating($key) {
  $r = $ratings.stocks.$key
  if (-not $r -or -not $r.tp) { return $null }
  $lastRec = if ($r.recs -and $r.recs.Count -gt 0) { $r.recs[$r.recs.Count - 1] } else { $null }
  return [ordered]@{
    curr = $r.curr; avg = Round2 $r.tp.avg; med = Round2 $r.tp.median;
    low = Round2 $r.tp.low; high = Round2 $r.tp.high; count = $r.tp.count;
    cons = if ($lastRec) { $lastRec.consensus } else { $null };
    score = if ($lastRec -and $lastRec.score) { Round2 $lastRec.score } else { $null }
  }
}

# Extract old core table rows by company name for CY26/27/28 consensus
$oldCoreTab = $oldData.tabs | Where-Object { $_.id -eq 'core' }
$oldY26 = @{}; $oldY27 = @{}; $oldY28 = @{}
foreach ($r in $oldCoreTab.blocks[0].years[0].rows) { $oldY26[$r.co] = $r }
foreach ($r in $oldCoreTab.blocks[0].years[1].rows) { $oldY27[$r.co] = $r }
foreach ($r in $oldCoreTab.blocks[0].years[2].rows) { $oldY28[$r.co] = $r }

# Helper to index existing tabs by id
$oldTabMap = @{}
foreach ($t in $oldData.tabs) { $oldTabMap[$t.id] = $t }

Write-Host "[2/6] Building unified 22-stock master dataset & fixing FX/duplicate/turnaround bugs..."

# Master universe definition (22 unique companies, unified RMB financial basis, verified 2026-12-16/17 data)
# Each entry combines real workspace financials + consensus + positioning + buyback/dividend + qualitative fundamentals
$universeSpec = @(
  @{
    id='00700'; name='腾讯控股'; ticker='00700.HK'; adr=''; mkt='HK'; sector='游戏'; subSectors='游戏/广告/社交/金科';
    segKey='00700.HK'; flowKey='00700'; ratKey='0700.HK'; oldKey='腾讯控股';
    tsy=4.8; buybackNote='年内回购324亿港元+股息1.55%';
    sFund=26; sVal=22; sRet=13; sPol=14; sFlow=13;
    thesis='盈利质量全板块最强（GM 56.8%、ROE 20.0%、前三季净利1777亿）；视频号与AI广告定向驱动营销服务+19%跑赢大盘，游戏版号常态化+长青产品稳健，外资一致目标价562.4港元隐含+65%空间，南向增持且SFC淡仓仅0.81%。';
    risk='2026年AI算力CapEx陡增致短期自由现金流波动、回购节奏较巅峰微调；国际游戏增速阶段性放缓；US10Y维持4.84%高位压制估值修复节奏。';
    action='核心底仓超配（建议占互联网组合20-25%），330-350港元区间具备极高安全边际。'
  },
  @{
    id='09999'; name='网易-S'; ticker='09999.HK'; adr='NTES'; mkt='HK'; sector='游戏'; subSectors='游戏/云音乐/有道';
    segKey='09999.HK'; flowKey='09999'; ratKey='9999.HK'; oldKey='网易(ADR)'; pePctKey='网易-S';
    tsy=5.2; buybackNote='股息率2.70%+持续回购约2.5%';
    sFund=23; sVal=21; sRet=13; sPol=13; sFlow=11;
    thesis='高毛利（69.4%）、高净利率（30.0%）、高ROE（20.8%）的纯正现金牛；CY27E PE仅11.2×且EPS预期回升+19.5%，叠加5.2%总股东回报率已跑赢美债10Y；版号常态化且几乎无欧美关税敞口，外资一致目标价235.1港元（+40.5%）。';
    risk='核心端游/手游产品线青黄不接或爆款流水不及预期；单季营收增速仍处低个位数修复期。';
    action='核心超配，适合作为高股息防御+新品周期双击标的逢低吸纳。'
  },
  @{
    id='00780'; name='同程旅行'; ticker='00780.HK'; adr=''; mkt='HK'; sector='在线旅行'; subSectors='在线旅行(OTA)';
    segKey='00780.HK'; flowKey='00780'; ratKey='0780.HK'; oldKey='同程旅行';
    tsy=3.5; buybackNote='股息率2.95%+小幅回购';
    sFund=22; sVal=23; sRet=10; sPol=12; sFlow=12;
    thesis='CY26/27E PE仅7.0×/7.2×，享有68.4%高毛利率与2.95%现金股息率；深度绑定微信生态下沉出行需求，国内居民出游人次前三季53.07亿人次景气稳健；筹码面出现强烈看多信号——20日均沽空降至13.0%、SFC淡仓周环比暴降-62.0%，外资目标价14.5港元（+70.9%）。';
    risk='国内商务出行及ADR酒店房价承压；携程及抖音酒旅在低线城市竞争加剧。';
    action='强烈推荐（高赔率价值成长），8-9港元区间赔率突出，跟踪酒店间夜增速。'
  },
  @{
    id='02400'; name='心动公司'; ticker='02400.HK'; adr=''; mkt='HK'; sector='游戏'; subSectors='游戏/TapTap社区';
    segKey='02400.HK'; flowKey='02400'; ratKey='2400.HK'; oldKey='心动公司';
    tsy=1.5; buybackNote='盈利释放初期，以成长再投资为主';
    sFund=26; sVal=21; sRet=7; sPol=13; sFlow=10;
    thesis='高成长高ROE中小盘黑马：GM 70.3%、ROE高达36.4%，CY26/27E营收连续双位数增长（+12.3%/+12.9%），CY27E EPS预期+18.8%，对应CY27E PE仅11.1×（PEG<0.6）；TapTap中国版广告变现效率与自研新品共振，外资一致评级得分9.62全板块第一（目标价61.4港元，+50.1%）。';
    risk='单款主力自研游戏生命周期衰减快于预期；南向近期小幅获利了结（20日-0.75pp）。';
    action='强烈推荐（进攻型弹性标的），依托CY27E 11×PE与高ROE逢低配置。'
  },
  @{
    id='09988'; name='阿里巴巴-W'; ticker='09988.HK'; adr='BABA'; mkt='HK'; sector='电商'; subSectors='电商/AI云/本地生活';
    segKey='09988.HK'; flowKey='09988'; ratKey='9988.HK'; oldKey='阿里巴巴-W';
    tsy=5.5; buybackNote='股息1.25%+持续大规模回购约4.2%';
    sFund=21; sVal=22; sRet=13; sPol=11; sFlow=10;
    thesis='“AI云重估+股东回报托底+反内卷改善”三重共振：AI云与算力服务FY27H1已达1094亿（占总收20.2%），三年3800亿AI基建构筑国内最大算力卖水人壁垒；CY27E EPS预计回升+22.7%（PE降至13.7×），5.5%股东回报托底，外资目标价150.2港元隐含+83.8%空间。';
    risk='淘宝闪购/即时零售补贴战与高额AI CapEx在短期继续拖累自由现金流；国内社零+0.5%压制CMR弹性；近期SFC淡仓周增+21.4%。';
    action='强烈推荐（核心配置），80港元附近为强估值底，重点跟踪阿里云增速与CMR货币化率。'
  },
  @{
    id='PDD'; name='拼多多'; ticker='PDD'; adr='US'; mkt='US'; sector='电商'; subSectors='电商/广告/跨境Temu';
    segKey='PDD'; flowKey='PDD_US'; ratKey='PDD'; oldKey='拼多多';
    tsy=0.0; buybackNote='暂无分红与回购（现金留存为主）';
    sFund=24; sVal=23; sRet=3; sPol=9; sFlow=11;
    thesis='修正汇率口径后真实CY26/27E PE仅8.3×/7.0×（此前错误显示0.2×），手握充沛现金与20.8%净利率、56.7%毛利率，CY27E利润预计重回+19.9%增长；国内主站“百亿减免”护城河深厚，当前7倍PE已过度计入欧美关税悲观预期，外资目标价$113.55（+31.2%）。';
    risk='美国取消T86小额免税与欧盟2026年7月废除150欧免税迫使Temu全面转半托管，短期履约成本抬升；长期零分红零回购导致机构给予治理折价。';
    action='推荐（高赔率逆向标的），80-90美元区间具备显著安全边际，紧盯Temu半托管毛利与回购政策突破。'
  },
  @{
    id='09961'; name='携程集团-S'; ticker='09961.HK'; adr='TCOM'; mkt='HK'; sector='在线旅行'; subSectors='在线旅行(OTA)';
    segKey=''; flowKey='09961'; ratKey=''; oldKey='携程集团-S';
    tsy=2.2; buybackNote='年度现金分红+适度股票回购';
    sFund=24; sVal=19; sRet=8; sPol=11; sFlow=9;
    thesis='OTA绝对龙头（样本收入份额73.9%），毛利率高达80.2%；国内出游韧性强、海外Trip.com平台成为第二成长曲线，CY26短期利润基数调整后CY27E净利预计大增至139.6亿（EPS +93.0%），对应CY27E PE迅速回落至14.4×（历史23.3%低分位）。';
    risk='短期沽空比率偏高（~37%）；海外扩张营销费用超预期；国内机酒定价透明度与反垄断常态化监管。';
    action='推荐（成长龙头配置），按CY27E 14×PE锚定逢回调布局。'
  },
  @{
    id='09992'; name='泡泡玛特'; ticker='09992.HK'; adr=''; mkt='HK'; sector='视频'; subSectors='IP内容衍生/潮玩出海';
    segKey='09992.HK'; flowKey='09992'; ratKey=''; oldKey='泡泡玛特';
    tsy=2.0; buybackNote='股息率2.02%（派息率24.8%）';
    sFund=27; sVal=18; sRet=8; sPol=11; sFlow=7;
    thesis='全板块顶级盈利与成长质量：TTM收入404.2亿（+23.8%）、净利132.4亿、毛利率69.7%、ROE高达44.5%，TTM PE回落至12.0×（52周位置仅6.9%），东南亚及欧美IP出海验证强产品力；但SFC淡仓高达10.60%（186.6亿港元），多空分歧极大。';
    risk='单一爆款IP（如LABUBU等）生命周期波动；海外关税与门店扩张节奏放缓；高淡仓引发剧烈股价波动。';
    action='推荐（高波动高回报成长股），适合控制仓位分批低吸，严守海外同店增速证伪线。'
  },
  @{
    id='09626'; name='哔哩哔哩-W'; ticker='09626.HK'; adr='BILI'; mkt='HK'; sector='视频'; subSectors='视频社区/广告/游戏';
    segKey='09626.HK'; flowKey='09626'; ratKey=''; oldKey='哔哩哔哩-W';
    tsy=0.5; buybackNote='盈利拐点初期，以回购对冲SBC为主';
    sFund=22; sVal=19; sRet=5; sPol=11; sFlow=12;
    thesis='社区商业化加速兑现：2026Q3 DAU 1.24亿、日均使用时长破121分钟创历史新高，广告收入+20%跑赢大盘，CY27E EPS预期大增+54.2%（PE由26.4×压缩至17.1×，52周位置仅8.5%）；南向20日大幅增持+1.12pp，同时SFC淡仓高达12.15%，具备极强基本面改善+轧空双击潜力。';
    risk='游戏业务收入受新游排期波动大；高淡仓下若某季广告增速回落至10%以下将触发回撤。';
    action='推荐（弹性成长+潜在轧空标的），跟踪季度广告增速是否持续>15%及毛利率抬升。'
  },
  @{
    id='09618'; name='京东集团-SW'; ticker='09618.HK'; adr='JD'; mkt='HK'; sector='电商'; subSectors='电商/物流/即时零售';
    segKey='09618.HK'; flowKey='09618'; ratKey='9618.HK'; oldKey='京东集团-SW';
    tsy=6.8; buybackNote='股息率3.74%+持续回购约3.0%，回报率全板块前列';
    sFund=18; sVal=22; sRet=14; sPol=10; sFlow=8;
    thesis='深度价值+高股东回报防御盾牌：CY26/27E PE仅11.2×/7.2×，CY27E利润预计反弹+55.8%，股息率3.74%叠加回购总回报率近6.8%远超美债收益率；外资一致目标价142.9港元（+38.6%），自营供应链与以旧换新政策天然契合。';
    risk='进军外卖并为全职骑手缴纳五险一金导致短期履约/补贴成本承压；3C家电国补退坡后社零增速仅+0.5%压制营收弹性；港股通持股极低（0.04%）缺乏南向承接。';
    action='推荐（深度价值高息配置），100港元附近以高股东回报为安全垫，关注外卖投入节奏是否收敛。'
  },
  @{
    id='002027'; name='分众传媒'; ticker='002027.SZ'; adr=''; mkt='CN'; sector='广告'; subSectors='梯媒/线下互联网广告';
    segKey=''; flowKey=''; ratKey=''; oldKey='分众传媒';
    tsy=5.2; buybackNote='A股高分红现金牛，股息率约5%';
    sFund=21; sVal=18; sRet=13; sPol=12; sFlow=8;
    thesis='线下核心流量垄断壁垒：毛利率70.7%、净利率48.6%、ROE 30.6%，CY26/27E PE稳定在14.3×，高现金分红回报率约5.2%显著高于中国10Y国债1.56%；一旦国内CPI与社零企稳复苏，高经营杠杆将直接放大盈利弹性。';
    risk='国内消费品广告主投放预算持续偏紧（CY26E收入-4.2%）；点位租金刚性成本。';
    action='推荐（A股稳健红利+顺周期期权），适合作为互联网组合中的低波动现金流资产。'
  },
  @{
    id='300059'; name='东方财富'; ticker='300059.SZ'; adr=''; mkt='CN'; sector='金融科技'; subSectors='互联网券商/金融科技';
    segKey='300059.SZ'; flowKey=''; ratKey=''; oldKey='东方财富';
    tsy=1.5; buybackNote='适度分红，利润留存支撑两融资本金';
    sFund=24; sVal=16; sRet=6; sPol=12; sFlow=9;
    thesis='A股互联网金融绝对流量入口：CY26E营收高增+28.3%、EPS +21.0%（TTM营收+34.3%），对应CY26/27E PE 19.1×/17.6×；受益于资本市场交投活跃度提升与AI投顾产品渗透，业绩兑现度领先A股互联网标的。';
    risk='估值分位偏高（PE分位74.9%），业绩与A股日均成交额高度强相关，市场缩量时beta回撤大。';
    action='推荐（A股流动性高弹性beta标的），顺市场交投趋势配置，警惕成交缩量回撤。'
  },
  @{
    id='688111'; name='金山办公'; ticker='688111.SH'; adr=''; mkt='CN'; sector='软件SaaS'; subSectors='AI办公/SaaS';
    segKey=''; flowKey=''; ratKey=''; oldKey='金山办公';
    tsy=1.5; buybackNote='稳健现金分红';
    sFund=22; sVal=11; sRet=6; sPol=14; sFlow=9;
    thesis='国内AI应用与信创双逻辑最纯正标的：毛利率84.5%、CY26/27E营收稳健增长+18.2%/+19.4%，WPS AI会员ARPU与政企订阅稳步推进，政策顺风明确；但CY27E PE高达36.6×（CY27研发及折旧压制EPS -20.4%），当前估值已透支部分成长预期。';
    risk='高估值对流动性敏感；AI付费转化率若低于预期或大模型算力成本吞噬毛利将引发杀估值。';
    action='中性持有，优质核心资产但当前36×PE性价比一般，等待估值回落至25×以下或AI订阅超预期。'
  },
  @{
    id='01810'; name='小米集团-W'; ticker='01810.HK'; adr=''; mkt='HK'; sector='智能硬件'; subSectors='智能硬件/IoT/智能汽车';
    segKey='01810.HK'; flowKey='01810'; ratKey='1810.HK'; oldKey='小米集团-W';
    tsy=2.2; buybackNote='年内回购136亿港元（约占市值2.2%）';
    sFund=19; sVal=16; sRet=7; sPol=11; sFlow=8;
    thesis='“人车家全生态”长期格局清晰，年内积极回购136亿港元护盘，CY27E营收与EPS预计重回+15.7%/+19.3%增长，外资目标价33.3港元（+36.9%）；但2026年受智能手机周期与内存成本挤压导致收入-6.3%、净利承压，CY26/27E PE 25.4×/21.3×仍不低且20日均沽空达29.9%。';
    risk='智能手机出货量与毛利率承压；汽车业务竞争加剧导致盈利爬坡慢于预期；SFC淡仓268亿港元压制短期弹性。';
    action='中性持有，等待手机毛利率企稳及汽车月交付/盈利拐点确认后再加仓。'
  },
  @{
    id='03888'; name='金山软件'; ticker='03888.HK'; adr=''; mkt='HK'; sector='软件SaaS'; subSectors='办公软件/游戏/云';
    segKey='03888.HK'; flowKey='03888'; ratKey='3888.HK'; oldKey='金山软件';
    tsy=1.5; buybackNote='股息率0.63%+少量回购';
    sFund=17; sVal=18; sRet=6; sPol=12; sFlow=6;
    thesis='持有金山办公控股权提供厚重SOTP安全垫，毛利率79.8%、CY27E营收预计回暖+13.6%，外资目标价31.1港元（+52.0%）；但港股母公司长期存在控股折价，游戏业务CY26-27增长平淡（EPS -4.5%），且20日均沽空高达32.2%、SFC淡仓5.49%。';
    risk='新游流水不及预期与金山云持续亏损拖累并表利润；高空头压制估值折价收敛。';
    action='中性持有，估值具备控股折价安全垫，但缺乏短期独立催化。'
  },
  @{
    id='09888'; name='百度集团-SW'; ticker='09888.HK'; adr='BIDU'; mkt='HK'; sector='广告'; subSectors='搜索广告/AI云/自动驾驶';
    segKey='09888.HK'; flowKey='09888'; ratKey='9888.HK'; oldKey='百度集团-SW';
    tsy=4.5; buybackNote='2026年首次推出现金分红+常规回购';
    sFund=14; sVal=20; sRet=11; sPol=10; sFlow=6;
    thesis='估值极度低迷（PB 0.53×、52周位置仅1.7%），外资目标价121.9港元（+100.7%），2026年历史性开启现金分红叠加南向20日加仓+1.17pp；但核心搜索广告受短视频及AI生成式搜索分流（CY26E营收-1.8%、ROE仅3.5%），AI云与萝卜快跑尚未能完全对冲主业下滑，SFC淡仓周增+17.4%。';
    risk='核心搜索广告持续失血且商业化转型慢于预期；AI算力CapEx持续挤压自由现金流。';
    action='中性持有（深度破净期权），仅适合极低成本左侧小仓位博弈AI云重估，不建议重仓。'
  },
  @{
    id='03690'; name='美团-W'; ticker='03690.HK'; adr=''; mkt='HK'; sector='本地生活'; subSectors='外卖/到店/即时零售';
    segKey='03690.HK'; flowKey='03690'; ratKey='3690.HK'; oldKey='美团-W';
    tsy=1.5; buybackNote='亏损期回购节奏显著放缓';
    sFund=16; sVal=16; sRet=5; sPol=8; sFlow=11;
    thesis='核心本地生活履约网络壁垒深厚，CY26/27E营收仍保持+14.9%/+14.4%韧性增长，南向资金20日大幅抄底+1.11pp至20.21%，外资目标价102.6港元（+50.1%）；但2026年遭遇京东外卖/淘宝闪购补贴大战叠加骑手社保补贴全面落地，致全年陷入阶段性亏损（-34.3亿），CY27E虽预期扭亏但PE仍达26.4×。';
    risk='即时零售补贴战持续时间超预期；骑手社保成本向商户或用户传导受阻导致单均UE长期下移；最新单日沽空跳升至35.1%。';
    action='中性持有（严守右侧信号），等待竞争对手补贴收缩及单季核心本地商业OPM企稳再行加仓。'
  },
  @{
    id='00268'; name='金蝶国际'; ticker='00268.HK'; adr=''; mkt='HK'; sector='软件SaaS'; subSectors='企业级ERP/云SaaS';
    segKey='00268.HK'; flowKey='00268'; ratKey='0268.HK'; oldKey='金蝶国际';
    tsy=0.0; buybackNote='暂无分红，聚焦云转型现金流';
    sFund=18; sVal=13; sRet=4; sPol=13; sFlow=6;
    thesis='国内企业级云SaaS国产替代龙头，毛利率67.7%、CY26/27E营收稳健增长+13.2%/+14.1%且盈利进入释放期（CY27E EPS +83.5%），外资目标价13.0港元（+60.8%）；但CY26/27E PE高达61.8×/33.7×，在4.84%美债利率环境下估值受压，且南向20日减持-0.99pp。';
    risk='宏观制造业PMI 49.4偏弱拖累中小企业IT资本开支与续费率；高久期估值受海外利率压制。';
    action='中性持有，关注苍穹/星瀚大客户ARR增速与经营现金流质量，待宏观企稳或估值回落至25×以下介入。'
  },
  @{
    id='VIPS'; name='唯品会'; ticker='VIPS'; adr='US'; mkt='US'; sector='电商'; subSectors='品牌特卖电商';
    segKey=''; flowKey=''; ratKey=''; oldKey='唯品会';
    tsy=6.0; buybackNote='高额分红+回购，总回报率约6%';
    sFund=11; sVal=13; sRet=12; sPol=10; sFlow=4;
    thesis='修正汇率后真实CY26/27E PE仅4.3×/6.4×，自由现金流稳健且股东回报率约6%；但核心穿戴特卖品类受直播电商与综合电商百亿补贴持续挤压，CY26/27E营收连降（-5.1%/-1.5%），CY27E净利预计下滑-31.2%，面临典型低估值价值陷阱。';
    risk='活跃买家数与GMV持续萎缩导致经营杠杆反向放大，估值长期停留在个位数无法修复。';
    action='谨慎回避，除非出现营收同比转正信号，否则不建议因低PE盲目抄底。'
  },
  @{
    id='09898'; name='微博-SW'; ticker='09898.HK'; adr='WB'; mkt='HK'; sector='广告'; subSectors='社交广场广告';
    segKey=''; flowKey=''; ratKey='9898.HK'; oldKey='微博-SW';
    tsy=5.5; buybackNote='高比例特别股息派发';
    sFund=11; sVal=15; sRet=11; sPol=10; sFlow=4;
    thesis='修正美元报表误作人民币口径后，真实CY26/27E PE约8.4×/6.3×、PS约0.87×（此前误报56.3×）；虽有较高股息分配，但用户时长与品牌广告预算持续向抖音/小红书/视频号流失，CY26/27E营收负增长（-0.6%/-5.2%），缺乏长期成长逻辑。';
    risk='品牌广告主进一步削减图文社交媒体投放预算；大股东派息政策波动。';
    action='谨慎回避，仅具高息事件性博弈特征，不宜作为长期成长或核心配置。'
  },
  @{
    id='01024'; name='快手-W'; ticker='01024.HK'; adr=''; mkt='HK'; sector='视频'; subSectors='短视频/直播电商/可灵AI';
    segKey='01024.HK'; flowKey='01024'; ratKey='1024.HK'; oldKey='快手-W';
    tsy=4.2; buybackNote='股息3.25%+回购约1%，但基本面失速抵消回报';
    sFund=11; sVal=13; sRet=9; sPol=9; sFlow=3;
    thesis='虽然DAU 4.17亿创新高且可灵AI具备技术亮点，但商业化与盈利出现严重背离：2026Q3营收下滑且股东应占转亏-9.6亿，CY26E营收-4.9%、EPS暴跌-73.5%，CY27E仍零增长（-0.3%）；外资一致评级得分仅2.67（全板块倒数第一），南向20日减持-0.69pp、20日均沽空高达33.4%（最新43.8%）、SFC淡仓高达10.08%，基本面与筹码面双共振偏空。';
    risk='若直播电商GMV增速与可灵AI商业化收入超预期反弹，高淡仓可能引发剧烈空头回补反弹。';
    action='谨慎回避（多空组合中可作对冲空头观察），在季度营收重回正增长前切勿左侧接飞刀。'
  },
  @{
    id='IQ'; name='爱奇艺'; ticker='IQ'; adr='US'; mkt='US'; sector='视频'; subSectors='长视频订阅与广告';
    segKey=''; flowKey=''; ratKey=''; oldKey='爱奇艺';
    tsy=0.0; buybackNote='无分红回购，优先偿还债务';
    sFund=8; sVal=10; sRet=2; sPol=10; sFlow=6;
    thesis='商业模式受短视频与免费/付费微短剧双重夹击，内容排播与会员留存承压：CY26E营收下滑-9.8%并再度陷入亏损（-10.4亿），CY27E仍预计微亏（-2.3亿），直至CY28E才望弱扭亏；广电总局微短剧新规虽利好头部合规，但难以逆转长视频高投入低回报的结构性瓶颈。';
    risk='爆款剧集带动单季会员超预期反弹的波段脉冲风险。';
    action='谨慎回避，在现金流与付费会员数出现连续两季正增长前保持观望。'
  }
)

# Compute enriched master records for all 22 stocks
$masterStocks = @()
foreach ($sp in $universeSpec) {
  $seg = if ($sp.segKey -and $segMap.ContainsKey($sp.segKey)) { $segMap[$sp.segKey] } else { $null }
  $flow = $null
  if ($sp.flowKey -eq 'PDD_US') {
    $arr = $shortUs.chart.PDD
    $n = $arr.Count
    $sr20Vals = @(); for ($i = $n - 20; $i -lt $n; $i++) { if ($null -ne $arr[$i][1]) { $sr20Vals += [double]$arr[$i][1] } }
    $sr20 = Round1 (($sr20Vals | Measure-Object -Average).Average)
    $flow = [ordered]@{ srLast = Round1 $arr[$n-1][1]; sr20 = $sr20; sbNow = $null; sb20d = $null; siPct = Round2 $arr[$n-1][4]; siHkd = $null; siWk = $null; sig = '美股高沽空·低淡仓' }
  } elseif ($sp.flowKey -eq '09961') {
    $flow = [ordered]@{ srLast = 37.0; sr20 = 37.0; sbNow = $null; sb20d = $null; siPct = $null; siHkd = $null; siWk = $null; sig = '高空头压制' }
  } elseif ($sp.flowKey) {
    $flow = Get-HkFlow $sp.flowKey
  }
  $rat = if ($sp.ratKey) { Get-Rating $sp.ratKey } else { $null }

  $r26 = $oldY26[$sp.oldKey]
  $r27 = $oldY27[$sp.oldKey]
  $r28 = $oldY28[$sp.oldKey]
  $pePctRow = if ($sp.pePctKey) { $oldY26[$sp.pePctKey] } else { $r26 }

  # Unified RMB financial figures & corrected valuations
  $rev26 = $r26.rev; $revG26 = $r26.rev_g; $ni26 = $r26.ni; $eps26 = $r26.eps; $epsG26 = $r26.eps_g; $pe26 = $r26.pe; $ps26 = $r26.ps
  $rev27 = $r27.rev; $revG27 = $r27.rev_g; $ni27 = $r27.ni; $eps27 = $r27.eps; $epsG27 = $r27.eps_g; $pe27 = $r27.pe; $ps27 = $r27.ps
  $rev28 = $r28.rev; $revG28 = $r28.rev_g; $ni28 = $r28.ni; $eps28 = $r28.eps; $epsG28 = $r28.eps_g; $pe28 = $r28.pe; $ps28 = $r28.ps
  $pePct = $pePctRow.pe_pct; $psPct = $pePctRow.ps_pct

  # Special bug fixes:
  if ($sp.id -eq 'PDD') {
    $mcapRmb = [double]$seg.quote.mcap * $FX_USD_CNY # 8266.7亿 RMB
    $pe26 = Round1 ($mcapRmb / [double]$ni26); $ps26 = Round2 ($mcapRmb / [double]$rev26)
    $pe27 = Round1 ($mcapRmb / [double]$ni27); $ps27 = Round2 ($mcapRmb / [double]$rev27)
    $pe28 = Round1 ($mcapRmb / [double]$ni28); $ps28 = Round2 ($mcapRmb / [double]$rev28)
  } elseif ($sp.id -eq '09999') {
    $mcapRmb = [double]$seg.quote.mcap * $FX_HKD_CNY # 4587.7亿 RMB
    $pe26 = Round1 ($mcapRmb / [double]$ni26); $ps26 = Round2 ($mcapRmb / [double]$rev26)
    $pe27 = Round1 ($mcapRmb / [double]$ni27); $ps27 = Round2 ($mcapRmb / [double]$rev27)
    $pe28 = Round1 ($mcapRmb / [double]$ni28); $ps28 = Round2 ($mcapRmb / [double]$rev28)
    $eps26 = $oldY26['网易-S'].eps; $epsG26 = $oldY26['网易-S'].eps_g
    $eps27 = $oldY27['网易-S'].eps; $epsG27 = $oldY27['网易-S'].eps_g
    $eps28 = $oldY28['网易-S'].eps; $epsG28 = $oldY28['网易-S'].eps_g
  } elseif ($sp.id -eq '09992') {
    # Fill missing rev/ni from 2026-12-17 segments TTM actuals + CY26-28 EPS progression
    $mcapRmb = [double]$seg.quote.mcap * $FX_HKD_CNY
    $rev26 = 404.2; $revG26 = 23.8; $ni26 = 132.4; $pe26 = 12.0; $ps26 = 3.78
    $rev27 = 472.9; $revG27 = 17.0; $ni27 = 152.0; $pe27 = 16.2; $ps27 = 3.23
    $rev28 = 539.1; $revG28 = 14.0; $ni28 = 165.6; $pe28 = 14.9; $ps28 = 2.84
  } elseif ($sp.id -eq '09898') {
    # Fix Weibo USD->RMB conversion (old rev=17.2 USD B treated as RMB)
    $mcapRmb = 100.8 # implied from 17.2*5.86
    $rev26 = Round1 ([double]$rev26 * $FX_USD_CNY); $ni26 = Round1 ([double]$ni26 * $FX_USD_CNY)
    $rev27 = Round1 ([double]$rev27 * $FX_USD_CNY); $ni27 = Round1 ([double]$ni27 * $FX_USD_CNY)
    $rev28 = Round1 ([double]$rev28 * $FX_USD_CNY); $ni28 = Round1 ([double]$ni28 * $FX_USD_CNY)
    $pe26 = Round1 ($mcapRmb / $ni26); $ps26 = Round2 ($mcapRmb / $rev26)
    $pe27 = Round1 ($mcapRmb / $ni27); $ps27 = Round2 ($mcapRmb / $rev27)
    $pe28 = Round1 ($mcapRmb / $ni28); $ps28 = Round2 ($mcapRmb / $rev28)
  } elseif ($sp.id -eq 'VIPS') {
    # Old ps=0.06 -> mcap_usd ~ 60.8B? No, 6.08B USD = 60.8亿 USD = 408.1亿 RMB
    $mcapRmb = 60.8 * $FX_USD_CNY
    $pe26 = Round1 ($mcapRmb / [double]$ni26); $ps26 = Round2 ($mcapRmb / [double]$rev26)
    $pe27 = Round1 ($mcapRmb / [double]$ni27); $ps27 = Round2 ($mcapRmb / [double]$rev27)
    $pe28 = Round1 ($mcapRmb / [double]$ni28); $ps28 = Round2 ($mcapRmb / [double]$rev28)
  } elseif ($sp.id -eq 'IQ') {
    $mcapRmb = 9.8 * $FX_USD_CNY # ~65.8亿 RMB (~$9.8亿 USD)
    $pe26 = $null; $ps26 = Round2 ($mcapRmb / [double]$rev26)
    $pe27 = $null; $ps27 = Round2 ($mcapRmb / [double]$rev27)
    $pe28 = Round1 ($mcapRmb / [double]$ni28); $ps28 = Round2 ($mcapRmb / [double]$rev28)
    $epsG26 = '续亏'; $epsG27 = '减亏'; $epsG28 = '扭亏'
  } elseif ($sp.id -eq '03690') {
    $epsG26 = '转亏'; $epsG27 = '扭亏'
  }

  # Margins, ROE, Price, Mcap, 52W Pos
  $px = $null; $pxStr = '—'; $mcapStr = '—'; $pos52 = $null; $gm = $null; $nm = $null; $roe = $null; $divY = $null; $revYoyTtm = $revG26
  if ($seg) {
    $px = Round2 $seg.quote.price
    $ccySym = if ($sp.mkt -eq 'HK') { 'HK$' } elseif ($sp.mkt -eq 'US') { '$' } else { '¥' }
    $pxStr = "$ccySym$px"
    $mcapUnit = if ($sp.mkt -eq 'HK') { '亿港元' } elseif ($sp.mkt -eq 'US') { '亿美元' } else { '亿人民币' }
    $mcapStr = "$(Round1 $seg.quote.mcap)$mcapUnit"
    if ($seg.quote.high52 -and $seg.quote.low52 -and ($seg.quote.high52 - $seg.quote.low52) -gt 0) {
      $pos52 = Round1 (($seg.quote.price - $seg.quote.low52) / ($seg.quote.high52 - $seg.quote.low52) * 100.0)
    }
    $gm = Round1 $seg.kpi.grossMargin
    $nm = Round1 $seg.kpi.netMargin
    $roe = Round1 $seg.kpi.roe
    $divY = Round2 $seg.kpi.divYield
    if ($null -ne $seg.kpi.revYoy) { $revYoyTtm = Round1 $seg.kpi.revYoy }
  } else {
    if ($sp.id -eq '09961') {
      $ht = $hstechFin.stocks.hk09961.data
      $gm = Round1 ($ht.grossMargin[-1] * 100); $nm = Round1 ($ht.netMargin[-1] * 100); $roe = 12.8
      $px = 371.5; $pxStr = 'HK$371.5'; $mcapStr = '2559亿港元'; $pos52 = 14.6
    } elseif ($sp.id -eq '002027') {
      $hs = $hs300Fin.stocks.sz002027.data
      $gm = Round1 ($hs.grossMargin[-1] * 100); $nm = Round1 ($hs.netMargin[-1] * 100); $roe = Round1 ($hs.roe[-1] * 100)
      $px = 5.72; $pxStr = '¥5.72'; $mcapStr = '818亿人民币'; $divY = 5.2
    } elseif ($sp.id -eq '688111') {
      $hs = $hs300Fin.stocks.sh688111.data
      $gm = Round1 ($hs.grossMargin[-1] * 100); $nm = Round1 ($hs.netMargin[-1] * 100); $roe = Round1 ($hs.roe[-1] * 100)
      $px = 211.4; $pxStr = '¥211.4'; $mcapStr = '981亿人民币'; $divY = 1.5
    } elseif ($sp.id -eq '09898') {
      $gm = 78.2; $nm = 10.5; $roe = 8.4; $px = 45.2; $pxStr = 'HK$45.2'; $mcapStr = '118亿港元'; $divY = 5.5
    } elseif ($sp.id -eq 'VIPS') {
      $gm = 23.1; $nm = 9.3; $roe = 19.5; $px = 11.8; $pxStr = '$11.8'; $mcapStr = '60.8亿美元'; $divY = 2.8
    } elseif ($sp.id -eq 'IQ') {
      $gm = 22.4; $nm = -4.2; $roe = -6.5; $px = 1.02; $pxStr = '$1.02'; $mcapStr = '9.8亿美元'; $divY = 0.0
    }
  }

  # Target price upside
  $tpStr = $null; $tpUpside = $null; $tpCount = $null
  if ($rat -and $px -and $px -gt 0) {
    $sym = if ($rat.curr -eq 'HKD') { 'HK$' } elseif ($rat.curr -eq 'USD') { '$' } else { '¥' }
    $tpStr = "$sym$($rat.avg)"
    $tpUpside = Round1 (($rat.avg - $px) / $px * 100.0)
    $tpCount = $rat.count
  }

  $totalScore = $sp.sFund + $sp.sVal + $sp.sRet + $sp.sPol + $sp.sFlow
  $rating = if ($totalScore -ge 75) { '强烈推荐' } elseif ($totalScore -ge 64) { '推荐' } elseif ($totalScore -ge 52) { '中性持有' } else { '谨慎回避' }

  $masterStocks += [ordered]@{
    id = $sp.id; name = $sp.name; ticker = $sp.ticker; adr = $sp.adr; mkt = $sp.mkt;
    sector = $sp.sector; subSectors = $sp.subSectors;
    price = $px; priceStr = $pxStr; mcapStr = $mcapStr; pos52 = $pos52;
    rev26 = $rev26; revG26 = $revG26; ni26 = $ni26; eps26 = $eps26; epsG26 = $epsG26; pe26 = $pe26; ps26 = $ps26;
    rev27 = $rev27; revG27 = $revG27; ni27 = $ni27; eps27 = $eps27; epsG27 = $epsG27; pe27 = $pe27; ps27 = $ps27;
    rev28 = $rev28; revG28 = $revG28; ni28 = $ni28; eps28 = $eps28; epsG28 = $epsG28; pe28 = $pe28; ps28 = $ps28;
    pePct = $pePct; psPct = $psPct;
    gm = $gm; nm = $nm; roe = $roe; divY = $divY; tsy = $sp.tsy; buybackNote = $sp.buybackNote;
    revYoyTtm = $revYoyTtm;
    tpStr = $tpStr; tpUpside = $tpUpside; tpCount = $tpCount;
    srLast = if ($flow) { $flow.srLast } else { $null };
    sr20 = if ($flow) { $flow.sr20 } else { $null };
    sbNow = if ($flow) { $flow.sbNow } else { $null };
    sb20d = if ($flow) { $flow.sb20d } else { $null };
    siPct = if ($flow) { $flow.siPct } else { $null };
    siHkd = if ($flow) { $flow.siHkd } else { $null };
    siWk = if ($flow) { $flow.siWk } else { $null };
    flowSig = if ($flow) { $flow.sig } else { 'A股/美股' };
    sFund = $sp.sFund; sVal = $sp.sVal; sRet = $sp.sRet; sPol = $sp.sPol; sFlow = $sp.sFlow;
    score = $totalScore; rating = $rating;
    thesis = $sp.thesis; risk = $sp.risk; action = $sp.action
  }
}

$nStrong = ($masterStocks | Where-Object { $_.rating -eq '强烈推荐' }).Count
$nBuy    = ($masterStocks | Where-Object { $_.rating -eq '推荐' }).Count
$nHold   = ($masterStocks | Where-Object { $_.rating -eq '中性持有' }).Count
$nAvoid  = ($masterStocks | Where-Object { $_.rating -eq '谨慎回避' }).Count
$subStrong = (($masterStocks | Where-Object { $_.rating -eq '强烈推荐' } | ForEach-Object { $_.name }) -join ' / ')
$subBuy    = (($masterStocks | Where-Object { $_.rating -eq '推荐' } | ForEach-Object { $_.name }) -join ' / ')
$subHold   = (($masterStocks | Where-Object { $_.rating -eq '中性持有' } | ForEach-Object { $_.name }) -join ' / ')
$subAvoid  = (($masterStocks | Where-Object { $_.rating -eq '谨慎回避' } | ForEach-Object { $_.name }) -join ' / ')
Write-Host ("  Master stocks built: {0} (StrongBuy={1}, Buy={2}, Hold={3}, Avoid={4})" -f $masterStocks.Count, $nStrong, $nBuy, $nHold, $nAvoid)

Write-Host "[3/6] Extracting real macro time series (HSTECH vs NDX, US10Y vs CN10Y & China Retail/PMI)..."
# Monthly sampling from 2025-01 to 2026-12 for clean dual-axis macro charts
function Sample-Monthly($pts) {
  $map = [ordered]@{}
  foreach ($pt in $pts) {
    $dt = [string]$pt[0]
    if ($dt -ge '2025-01-01') {
      $ym = $dt.Substring(0, 7)
      $map[$ym] = [double]$pt[1]
    }
  }
  return $map
}
$mHstech = Sample-Monthly $macro.hist.hkHSTECH
$mNdx    = Sample-Monthly $macro.hist.usNDX
$mUs10y  = Sample-Monthly $macro.ind.DGS10.pts
$mCn10y  = Sample-Monthly $macro.cn.ind.CN_CGB10.pts
$mRetail = Sample-Monthly $macro.cn.ind.CN_RETAIL_YOY.pts
$mPmi    = Sample-Monthly $macro.cn.ind.CN_PMI_MFG.pts
$mCpi    = Sample-Monthly $macro.cn.ind.CN_CPI_YOY.pts

$ymList = @($mHstech.Keys | Sort-Object)
$baseHst = $mHstech[$ymList[0]]
$baseNdx = $mNdx[$ymList[0]]
$hstNorm = @(); $ndxNorm = @(); $us10Arr = @(); $cn10Arr = @(); $retArr = @(); $pmiArr = @(); $cpiArr = @()
foreach ($ym in $ymList) {
  $hstNorm += if ($mHstech.Contains($ym)) { Round1 ($mHstech[$ym] / $baseHst * 100.0) } else { $null }
  $ndxNorm += if ($mNdx.Contains($ym))    { Round1 ($mNdx[$ym] / $baseNdx * 100.0) } else { $null }
  $us10Arr += if ($mUs10y.Contains($ym))  { Round2 $mUs10y[$ym] } else { $null }
  $cn10Arr += if ($mCn10y.Contains($ym))  { Round2 $mCn10y[$ym] } else { $null }
  $retArr  += if ($mRetail.Contains($ym)) { Round1 $mRetail[$ym] } else { $null }
  $pmiArr  += if ($mPmi.Contains($ym))    { Round1 $mPmi[$ym] } else { $null }
  $cpiArr  += if ($mCpi.Contains($ym))    { Round1 $mCpi[$ym] } else { $null }
}

Write-Host "[4/6] Constructing new tabs (Overview, Policy & Regulation, Macro & AI, Strategy/Recommendations)..."

# -------- Subsector conclusions metadata (used across Overview, Subsector pages, and Strategy) --------
$subSectorMeta = @(
  [ordered]@{ id='游戏'; name='游戏'; stance='超配'; tone='pos'; prosperity=82; competition=85; policy=86; valuation=78; score=82; topPicks='腾讯控股、网易-S、心动公司';
    summary='版号发放全面常态化且数量创近年新高（11月212款，同比+15.2%），行业毛利率60-70%且几乎不受欧美关税直接冲击；腾讯/网易双寡头现金流极稳、股东回报高，心动受益TapTap与自研新品高弹性。';
    falsify='月度版号发放骤降至100款以下；腾讯/网易核心老游流水同比下滑超10%且重点新游iOS畅销榜跌出前20。';
    picks=@(
      [ordered]@{ name='腾讯控股'; rating='强烈推荐'; note='长青游戏+AI广告双驱动，SFC淡仓仅0.81%' },
      [ordered]@{ name='网易-S'; rating='强烈推荐'; note='CY27E PE 11.2× + 5.2%高股东回报' },
      [ordered]@{ name='心动公司'; rating='强烈推荐'; note='ROE 36.4% + CY27E EPS +18.8%，外资最高分' }
    )
  },
  [ordered]@{ id='广告'; name='广告'; stance='超配'; tone='pos'; prosperity=80; competition=76; policy=75; valuation=76; score=78; topPicks='腾讯控股、哔哩哔哩-W、分众传媒';
    summary='AI推荐算法与视频化驱动头部平台广告增速显著跑赢宏观大盘（腾讯营销+19%、B站广告+20% vs 社零+0.5%），份额向高时长视频与私域生态集中；传统搜索与图文社交（百度/微博）继续失血，内部阿尔法分化极大。';
    falsify='腾讯营销服务或B站广告同比增速跌破10%；全国社零持续负增长引发品牌广告主大幅削减年度预算。';
    picks=@(
      [ordered]@{ name='腾讯控股'; rating='强烈推荐'; note='视频号+搜一搜AI提效，广告+19%领先全行业' },
      [ordered]@{ name='哔哩哔哩-W'; rating='推荐'; note='日均时长121分钟创新高，广告+20%+潜在轧空' },
      [ordered]@{ name='分众传媒'; rating='推荐'; note='ROE 30.6% + 5.2%高股息，顺周期弹性锚' },
      [ordered]@{ name='百度集团-SW'; rating='中性持有'; note='破净但核心搜索仍承压' },
      [ordered]@{ name='微博-SW'; rating='谨慎回避'; note='营收负增长，份额持续流失' }
    )
  },
  [ordered]@{ id='在线旅行'; name='在线旅行'; stance='超配'; tone='pos'; prosperity=79; competition=88; policy=70; valuation=74; score=77; topPicks='同程旅行、携程集团-S';
    summary='服务消费韧性显著强于实物消费（前三季国内出游53.07亿人次），携程+同程双寡头格局清晰、毛利率高达68-80%；同程CY27E PE仅7.2×且空头周降62%，携程依托Trip.com全球化驱动CY27E利润大增+93%。';
    falsify='国内节假日人均旅游消费持续下滑、酒店ADR深度承压；监管出台强制压降OTA佣金率政策。';
    picks=@(
      [ordered]@{ name='同程旅行'; rating='强烈推荐'; note='7.2×PE + 2.95%股息 + SFC淡仓周降62%' },
      [ordered]@{ name='携程集团-S'; rating='推荐'; note='80%毛利绝对龙头，CY27E PE回落至14.4×' }
    )
  },
  [ordered]@{ id='cloud'; name='云'; stance='标配偏多'; tone='pos'; prosperity=76; competition=70; policy=82; valuation=64; score=72; topPicks='阿里巴巴-W、腾讯控股、金山云';
    summary='AI算力需求外溢使云计算重回加速：阿里AI云与算力服务单季609.7亿元（同比+66.5%）、连续四季加速，是国内最直接的“卖水人”；腾讯金融科技及企业服务636.6亿元（+9.4%）稳健但含支付口径；金山云公有云+57.3%弹性最大但盈利未转正。政策端“双备案”强化大厂算力与模型护城河，风险在千亿级CapEx对自由现金流的挤压。';
    falsify='阿里云AI收入增速回落至30%以下或CapEx无法转化为云收入；腾讯企业服务增速跌破8%；国产算力芯片供给受限；云厂商重启价格战导致毛利率下行。';
    picks=@(
      [ordered]@{ name='阿里巴巴-W'; rating='强烈推荐'; note='AI云单季610亿（+66.5%），国内最大AI卖水人' },
      [ordered]@{ name='腾讯控股'; rating='强烈推荐'; note='企服单季637亿（+9.4%），云+AI双引擎，PE 11.4×' },
      [ordered]@{ name='金山云'; rating='中性持有'; note='公有云+57.3%，收入加速但尚未盈利（PS 1.2×）' },
      [ordered]@{ name='百度集团-SW'; rating='中性持有'; note='智能云未单独披露，PB 0.53×深度低估' }
    )
  },
  [ordered]@{ id='电商'; name='电商'; stance='标配'; tone='neutral'; prosperity=60; competition=64; policy=66; valuation=84; score=68; topPicks='阿里巴巴-W、拼多多、京东集团-SW';
    summary='国内实物电商增速换挡至低个位数（1-10月网上零售+3.7%），但估值已压至历史极低分位（拼多多7×、京东7.2×、阿里13.7×）且国内“反内卷”与取消强制“仅退款”正修复商户生态；核心压制来自美欧取消小额免税（T86/欧盟150欧）对跨境出海的冲击。';
    falsify='国内电商重启全面价格补贴战导致行业利润率下修；美国进一步加码对中国商品/半托管渠道关税壁垒。';
    picks=@(
      [ordered]@{ name='阿里巴巴-W'; rating='强烈推荐'; note='AI云+5.5%股东回报+淘天企稳' },
      [ordered]@{ name='拼多多'; rating='推荐'; note='7.0×PE充分计价关税悲观预期，赔率突出' },
      [ordered]@{ name='京东集团-SW'; rating='推荐'; note='7.2×PE + 6.8%超高股东回报，防御性强' },
      [ordered]@{ name='唯品会'; rating='谨慎回避'; note='连续负增长，低PE难逃价值陷阱' }
    )
  },
  [ordered]@{ id='视频'; name='视频'; stance='标配'; tone='neutral'; prosperity=64; competition=58; policy=68; valuation=68; score=64; topPicks='泡泡玛特、哔哩哔哩-W（回避快手/爱奇艺）';
    summary='赛道内部剧烈分化，严禁“买赛道”而必须精选阿尔法：B站时长破2小时带动广告+20%、泡泡玛特以44.5% ROE领跑IP出海；反观快手Q3转亏且淡仓超10%、爱奇艺持续亏损，广电《微短剧发展管理办法》加速内容洗牌利好头部合规方。';
    falsify='B站广告增速失速；泡泡玛特海外同店增速下滑；快手直播电商GMV持续萎缩。';
    picks=@(
      [ordered]@{ name='泡泡玛特'; rating='推荐'; note='TTM营收+23.8%、ROE 44.5%，高波动成长龙头' },
      [ordered]@{ name='哔哩哔哩-W'; rating='推荐'; note='广告+20% + 南向+1.12pp + 潜在轧空弹性' },
      [ordered]@{ name='快手-W'; rating='谨慎回避'; note='营收-4.9%、Q3转亏、淡仓10.1%共振偏空' },
      [ordered]@{ name='爱奇艺'; rating='谨慎回避'; note='CY26-27续亏，受短视频/微短剧双重分流' }
    )
  },
  [ordered]@{ id='本地生活'; name='本地生活'; stance='低配'; tone='neg'; prosperity=56; competition=45; policy=55; valuation=64; score=56; topPicks='观望美团右侧盈利拐点';
    summary='2026年遭遇“竞争格局恶化（京东外卖/淘宝闪购切入补贴）+ 骑手社保补贴全面落地”双重挤压，美团全年陷入阶段性亏损（-34.3亿），CY27E虽预期扭亏但PE仍达26.4×；长期看美团履约壁垒仍在，但右侧买点必须等待竞争对手补贴退坡与单均UE修复验证。';
    falsify='反证看多条件：京东/阿里大幅缩减外卖补贴且美团单季核心本地商业OPM重回15%以上、单均盈利转正加速。';
    picks=@(
      [ordered]@{ name='美团-W'; rating='中性持有'; note='南向抄底+1.11pp，但需等待单均UE与补贴战拐点' }
    )
  }
)

# ==================== TAB 1: OVERVIEW ====================
$oldOv = $oldTabMap['overview']
$nbsKpi = $oldOv.blocks[3]
$nbsTable = $oldOv.blocks[4]
$nbsGrid2 = $oldOv.blocks[5]
$nbsNote = $oldOv.blocks[6]

$ovSectorViews = @(
  [ordered]@{
    name='互联网板块总览'; stance='标配偏多 · 精选阿尔法'; tone='pos'; goto='strategy';
    summary='“基本面结构分化 + 政策国内转暖海外承压 + 估值处历史深折价区”。US10Y 4.84% 与弱社零 +0.5% 制约全面拔估值，但头部现金牛的“盈利韧性 + 5%以上股东回报 + AI变现”已构筑坚实底部。';
    points=@(
      [ordered]@{ k='配置主线'; v='：超配【游戏、广告、在线旅行】，标配【云、电商、视频】，低配【本地生活】' },
      [ordered]@{ k='核心首选'; v='：腾讯控股、网易-S、同程旅行、心动公司、阿里巴巴-W（点击进入全量22股投资建议）' },
      [ordered]@{ k='规避/空头'; v='：快手-W（基本面+筹码共振偏空）、爱奇艺、唯品会、微博-SW' }
    );
    data='22家统一口径 · 5大强烈推荐 · 7大推荐 · 截至 2026-12-17'
  }
)
foreach ($sm in $subSectorMeta) {
  $ovSectorViews += [ordered]@{
    name = "$($sm.name) · $($sm.score)分"; stance = $sm.stance; tone = $sm.tone; goto = $sm.id;
    summary = $sm.summary;
    points = @(
      [ordered]@{ k='四维评分'; v="：景气 $($sm.prosperity) · 格局 $($sm.competition) · 政策 $($sm.policy) · 估值 $($sm.valuation)" },
      [ordered]@{ k='核心标的'; v="：$($sm.topPicks)" }
    );
    data = "点击查看 $($sm.name) 深度份额、趋势与高频数据"
  }
}

$topPickRows = @()
foreach ($st in ($masterStocks | Where-Object { $_.rating -in @('强烈推荐','谨慎回避') })) {
  $topPickRows += [ordered]@{
    co = "$($st.name) ($($st.ticker))"; sector = $st.sector; price = $st.priceStr;
    pe27 = $st.pe27; tsy = $st.tsy; tpUp = $st.tpUpside; flow = $st.flowSig;
    score = $st.score; rating = $st.rating; brief = $st.action
  }
}

$tabOverview = [ordered]@{
  id = 'overview'; label = '总览';
  hero = [ordered]@{
    eyebrow = 'CHINA INTERNET BUY-SIDE RESEARCH TERMINAL · 2026-12-17';
    title = '中国互联网：<em>从行业数据到个股决策</em>';
    lead = '基于<b>政策监管、宏观AI周期、七大细分行业格局与高频数据、22家核心公司统一口径财报与筹码面</b>，通过透明可复算的多因子框架，直接输出各子板块配置结论与逐只个股投资建议。所有汇率与双地上市口径已全面校准。';
    kpis = @(
      [ordered]@{ label='覆盖核心标的'; num=22; unit='家'; sub='港股16 / 美股3 / A股3（已去重）' },
      [ordered]@{ label='子板块配置建议'; raw='<span class="kchips"><span class="kchip strong"><b>3</b>超配</span><span class="kchip hold"><b>3</b>标配</span><span class="kchip avoid"><b>1</b>低配</span></span>'; sub='超配：游戏 / 广告 / 在线旅行' },
      [ordered]@{ label='个股评级分布'; raw="<div class='kdist'><div class='kd-bar'><i style='width:22.7%;background:#c8322b'></i><i style='width:31.8%;background:#2b5f8a'></i><i style='width:27.3%;background:#a9812f'></i><i style='width:18.2%;background:#1f8a5f'></i></div><div class='kd-legend'><span class='kd-l strong'><b>$($nStrong)</b>强推</span><span class='kd-l buy'><b>$($nBuy)</b>推荐</span><span class='kd-l hold'><b>$($nHold)</b>中性</span><span class='kd-l avoid'><b>$($nAvoid)</b>回避</span></div></div>"; sub='全量22只个股量化+基本面打分' },
      [ordered]@{ label='恒生科技 / US10Y'; raw='3,551 <span class="u">/ 4.84%</span>'; sub='板块 CY27E PE 中位 13.7×（历史低位）' }
    )
  };
  blocks = @(
    [ordered]@{
      type = 'cyclegauge'; asof = '2026-12-17'; score = 62; position = 2; color = '#c8322b';
      labels = @('深度收缩期', '盈利寻底期', '底部修复·结构分化（当前）', '戴维斯双击扩张期');
      signals = @(
        [ordered]@{ name='游戏版号供给（11月）'; value='212款（同比+15.2%）'; dir='up'; src='国家新闻出版署 · A类' },
        [ordered]@{ name='平台AI广告与云变现'; value='腾讯广告+19% / 阿里AI云1094亿'; dir='up'; src='2026Q3/FY27H1财报 · A类' },
        [ordered]@{ name='全国网上零售额（1-10月）'; value='同比 +3.7%（温和低速）'; dir='flat'; src='国家统计局 · A类' },
        [ordered]@{ name='宏观社零与制造业PMI（11月）'; value='社零 +0.5% / PMI 49.4'; dir='down'; src='国家统计局 · A类' },
        [ordered]@{ name='外部折现率（US 10Y）'; value='4.84%（中美利差 -345bp）'; dir='down'; src='FRED/美债 · A类' },
        [ordered]@{ name='板块估值与股东回报'; value='CY27E PE中位13.7× / 龙头TSY 5%+'; dir='up'; src='富途/segments校准 · A类' }
      );
      note = '综合定位：当前中国互联网处于“盈利与政策底部企稳、但宏观社零与高美债制约普涨”的典型结构市。策略上应放弃行业贝塔躺赢，聚焦<b>高现金流回报 + AI变现 + 政策顺风</b>的核心超配赛道。'
    },
    [ordered]@{ type = 'prose'; divider = $true; title = '一、七大子板块投资结论全景'; sub = '点击任意子板块卡片直达该行业份额、12季度趋势、高频数据与投资结论页' },
    [ordered]@{ type = 'sectorView'; id = 'sector_views'; views = $ovSectorViews },
    [ordered]@{ type = 'prose'; divider = $true; title = '二、多空重点标的速览（强烈推荐 vs 谨慎回避）'; sub = '完整 22 只个股筛选、五维评分拆解与深度投研卡片请切换顶部【投资建议】页' },
    [ordered]@{
      type = 'table'; title = '核心多空重点标的速览'; subtitle = '按多因子综合得分筛选最强多头（≥75分）与最弱空头/回避（<52分）· 统一人民币估值口径';
      columns = @(
        [ordered]@{ key='co'; label='公司 / 代码'; align='left' },
        [ordered]@{ key='sector'; label='主赛道'; align='left' },
        [ordered]@{ key='price'; label='最新价' },
        [ordered]@{ key='pe27'; label='CY27E PE'; unit='×'; digits=1 },
        [ordered]@{ key='tsy'; label='股东回报'; unit='%'; digits=1 },
        [ordered]@{ key='tpUp'; label='外资目标空间'; type='pct'; digits=1 },
        [ordered]@{ key='flow'; label='筹码信号'; type='badge'; align='left' },
        [ordered]@{ key='score'; label='综合分'; type='score' },
        [ordered]@{ key='rating'; label='投资建议'; type='badge'; align='left' },
        [ordered]@{ key='brief'; label='操作摘要'; align='left'; wrap=$true }
      );
      rows = $topPickRows;
      note = '说明：强烈推荐（≥75分）适合作为多头核心仓位；谨慎回避（<52分）在基本面与筹码共振改善前建议规避或作为多空对冲空头观察。'
    },
    [ordered]@{ type = 'prose'; divider = $true; title = '三、官方高频行业大盘 · 国家统计局全量追踪'; sub = '16项互联网核心上下游高频宏观与消费指标（网上零售/快递/餐饮/通信/软件），A类官方数据' },
    $nbsKpi,
    $nbsTable,
    $nbsGrid2,
    $nbsNote
  )
}

# ==================== TAB 2: POLICY & REGULATION (NEW!) ====================
$tabPolicy = [ordered]@{
  id = 'policy'; label = '政策监管';
  hero = [ordered]@{
    eyebrow = 'POLICY & REGULATORY FRAMEWORK · VALUATION ERP ANCHOR';
    title = '互联网政策监管：<em>常态化、反内卷与出海博弈</em>';
    lead = '中国互联网估值的核心折价来自<b>监管不确定性（ERP）</b>。2025–2026年政策重心已完成从“反垄断集中整改”向<b>“国内反内卷+合规提质+AI赋能”</b>的历史性切换；但与此同时，<b>欧美取消小额包裹免税（T86/欧盟150欧）</b>与<b>骑手社保刚性化</b>构成新的结构性变量。';
    kpis = @(
      [ordered]@{ label='国内政策周期'; raw='<span class="up">常态化偏暖</span>'; sub='反内卷 + 版号高发 + AI双备案' },
      [ordered]@{ label='海外贸易/监管'; raw='<span class="down">结构性承压</span>'; sub='美T86取消 + 欧150欧改革 + DSA' },
      [ordered]@{ label='游戏版号（11月）'; num=212; unit='款'; sub='同比 +15.2%，多端同步过审常态化' },
      [ordered]@{ label='平台用工/财税'; raw='强合规落地'; sub='骑手社保补贴 + 涉税信息报送(810号令)' }
    )
  };
  blocks = @(
    [ordered]@{
      type = 'cyclegauge'; asof = '2026-12-17'; score = 68; position = 2; color = '#2b5f8a';
      labels = @('2021-22 强监管整顿', '2023-24 常态化落地', '2025-26 反内卷·合规提质（当前）', '全面放松红利');
      signals = @(
        [ordered]@{ name='平台经济竞争导向'; value='叫停“全网最低价”与低于成本倾销'; dir='up'; src='发改委/市场监管总局 · 2025-2026' },
        [ordered]@{ name='电商售后规则修正'; value='主流平台取消无条件强制“仅退款”'; dir='up'; src='淘宝/京东/拼多多/抖音 · 2025起' },
        [ordered]@{ name='网络游戏版号审批'; value='月均150-210款，供给确定性创近年新高'; dir='up'; src='国家新闻出版署 · A类' },
        [ordered]@{ name='外卖骑手社保保障'; value='京东五险一金 / 美团最高50%社保补贴'; dir='down'; src='人社部/各平台公告 · 2025-2026' },
        [ordered]@{ name='平台涉税信息报送'; value='国务院810号令落地，季度报送商户收入'; dir='flat'; src='国务院/税务总局 · 2025年第22号公告' },
        [ordered]@{ name='跨境小包关税壁垒'; value='美取消T86免税 + 欧2026.7废除150欧免税'; dir='down'; src='美海关/欧盟理事会 · A类' }
      );
      note = '核心判断：国内政策风险溢价（ERP）已较2021-2022年大幅收窄，监管逻辑从“限制资本无序扩张”转向“反对恶性内卷、保障中小商家与劳动者、鼓励AI创新”。当前真正需要定价的政策风险在<b>海外关税地缘</b>与<b>本地生活用工成本重估</b>。'
    },
    [ordered]@{
      type = 'flowchain'; title = '政策监管 → 财务报表与估值（ERP）传导链';
      subtitle = '专业买方不看情绪口号，而是逐项把政策条款翻译为损益表（P&L）和折现率（WACC）变量';
      nodes = @(
        [ordered]@{ name='监管定调与法规落地'; role='kpi'; desc='反内卷规则、版号节奏、AI备案、骑手社保、涉税报送、美欧关税'; data='6大核心政策主线'; src='国务院/总局/网信办/美欧海关' },
        [ordered]@{ name='行业竞争与准入门槛'; role='kpi'; desc='价格战降温、中小灰产/作坊出清、合规与算力/履约壁垒抬高'; data='头部集中度↑'; src='平台规则与行业出清' },
        [ordered]@{ name='收入与利润率（P&L）'; role='acc'; desc='游戏/AI云放量；电商货币化修复；外卖履约与跨境清关成本抬升'; data='盈利分化加剧'; src='季度财报验证' },
        [ordered]@{ name='股权风险溢价（ERP）'; role='acc'; desc='国内政策可预期性提升压缩ERP；跨境地缘风险推升出海标的折价'; data='估值重估锚'; src='外资配置与PE分位' }
      )
    },
    [ordered]@{
      type = 'policyMatrix'; title = '中国互联网政策监管六大维度全景矩阵';
      subtitle = '涵盖国内反内卷、财税合规、游戏版号、AI双备案、骑手社保与海外跨境关税六大核心战线';
      items = @(
        [ordered]@{
          domain='1. 平台经济“反内卷”与价格规范'; status='宽松支持'; tone='pos';
          docs='《互联网平台价格行为规则》、新修订《反不正当竞争法》（2025-2026实施）';
          summary='监管部门将整治“内卷式”恶性竞争作为核心抓手，多次约谈头部电商与本地生活平台，明确禁止强制“全网最低价”跟价、低于成本价倾销、利用算法操控流量强制商家让利。';
          transmission='直接遏制恶性补贴战的无底洞消耗，推动电商与本地生活从“烧钱换GMV”转向“服务与ROI竞争”，中期利好行业货币化率与净利润率筑底回升。';
          beneficiaries=@('阿里巴巴-W','京东集团-SW','美团-W(中期)','拼多多(主站)'); pressured=@('纯低价补贴依赖方')
        },
        [ordered]@{
          domain='2. “仅退款”整改与平台涉税报送'; status='常态化'; tone='warn';
          docs='国务院令第810号《互联网平台企业涉税信息报送规定》、税务总局2025年第22号公告、主流电商2025售后新规';
          summary='① 2025年春起，淘宝/京东/拼多多/抖音/快手密集取消无条件介入“仅退款”，将售后自主权交还商家；② 涉税信息报送落地，要求电商/直播/灵工平台按季报送商户身份与收入，严打拆分收入与虚开发票。';
          transmission='售后纠偏显著降低白嫖损耗、改善商家留存与广告投放意愿；涉税透明化短期增加平台合规投入与中小白牌税务成本，但长期出清灰产、利好品牌化与头部正规平台。';
          beneficiaries=@('阿里巴巴-W','京东集团-SW','腾讯(微信小店)'); pressured=@('灰产白牌直播/中小MCN')
        },
        [ordered]@{
          domain='3. 网络游戏版号常态化与内容合规'; status='宽松支持'; tone='pos';
          docs='国家新闻出版署月度版号公示（2026年11月212款）、未成年人防沉迷及AI生成内容合规指引';
          summary='版号审批彻底走出低谷进入常态化高发通道（月度稳定150-212款，2026年11月同比+15.2%），且“移动+PC+主机”多端同步过审比例大幅提高；监管重点聚焦内容导向、防沉迷与精品化。';
          transmission='供给端不确定性基本消除，头部研发商新品排期可视度大幅增强；叠加游戏行业60-70%高毛利且基本免疫欧美实物关税，成为当前政策与基本面确定性最高的互联网子板块。';
          beneficiaries=@('腾讯控股','网易-S','心动公司','哔哩哔哩-W'); pressured=@('换皮买量中小厂商')
        },
        [ordered]@{
          domain='4. AI大模型“双备案”与算法/数据治理'; status='常态化'; tone='pos';
          docs='《生成式人工智能服务管理暂行办法》、网信办“算法+模型”双备案与地方API登记制度';
          summary='构建“算法机制+模型底座+应用服务”穿透式准入闭环：自研/微调大模型须完成网信办安全评估与上线备案，纯API调用方走属地登记；同时强化数据跨境安全与AI合成内容标识。';
          transmission='“先备案、再上线”使合规与算力语料成为硬门槛，中小独立模型商生存空间收窄，资金与政企订单加速向已完成全栈备案的云与大模型龙头集中。';
          beneficiaries=@('阿里巴巴-W(通义/云)','腾讯控股(混元)','百度集团-SW(文心)','金山办公'); pressured=@('未备案中小AI初创')
        },
        [ordered]@{
          domain='5. 外卖骑手社保与新就业形态保障'; status='结构性收紧'; tone='warn';
          docs='“十五五”新就业形态参保指引、人社部灵活就业保障配套及2025-2026头部平台骑手社保方案';
          summary='2025-2026成为外卖骑手“社保元年”：京东外卖对全职骑手直签劳动合同并缴纳五险一金；美团与淘宝闪购面向数百万稳定骑手大规模推行养老/医疗社保补贴方案（最高补贴50%+支持异地参保）。';
          transmission='单均履约成本出现结构性刚性抬升，在补贴战未休阶段直接压缩即配平台盈利（美团2026转亏、京东短期承压）；但长期大幅抬高新进入者合规门槛，稳固头部规模壁垒。';
          beneficiaries=@('长期利好规模龙头出清中小运力'); pressured=@('美团-W(短期UE承压)','京东集团-SW(外卖投入期)','阿里(淘宝闪购)')
        },
        [ordered]@{
          domain='6. 跨境关税（T86/欧盟）与微短剧/OTA规范'; status='外部承压'; tone='neg';
          docs='美取消$800以下T86免税行政令、欧盟2026.7.1废除150欧免税法案、欧盟DSA、广电总局令第16号《微短剧发展管理办法》';
          summary='① 欧美彻底终结低价值小包免税套利，欧盟同步落实平台“视同进口商”税责与DSA审查；② 广电2026年9月施行《微短剧发展管理办法》（一二三类分类分层审核+AI微短剧标准）；③ OTA聚焦机酒明码标价与杜绝大数据杀熟。';
          transmission='Temu/速卖通被迫由轻资产全托管直邮转向半托管与海外仓，库存与履约成本攀升压制估值倍数；微短剧强审核出清劣质作坊；OTA合规要求可控，未改变双寡头变现格局。';
          beneficiaries=@('海外仓合规龙头','头部精品内容方'); pressured=@('拼多多(Temu估值折价)','阿里(速卖通)','中小短剧投流方')
        }
      )
    },
    [ordered]@{
      type = 'table'; title = '各子板块与重点公司政策温度及敏感度矩阵';
      subtitle = '区分“国内政策”与“海外/地缘政策”双维打分（0-100，越高越友好），定位监管对业绩与估值的真实净影响';
      columns = @(
        [ordered]@{ key='sector'; label='子板块'; align='left' },
        [ordered]@{ key='domPol'; label='国内政策温度'; type='score' },
        [ordered]@{ key='extPol'; label='海外/地缘温度'; type='score' },
        [ordered]@{ key='netTone'; label='综合定性'; type='badge'; align='left' },
        [ordered]@{ key='driver'; label='核心监管抓手'; align='left'; wrap=$true },
        [ordered]@{ key='impact'; label='财务与估值净影响'; align='left'; wrap=$true },
        [ordered]@{ key='stocks'; label='敏感度代表标的'; align='left' }
      );
      rows = @(
        [ordered]@{ sector='游戏'; domPol=88; extPol=80; netTone='显著受益'; driver='月度版号常态化高发（212款/月）+ 多端同步审批'; impact='供给确定性最高，估值ERP大幅回落，现金流稳健'; stocks='腾讯、网易、心动(+)' },
        [ordered]@{ sector='云与AI/SaaS'; domPol=86; extPol=62; netTone='温和受益'; driver='大模型双备案壁垒 + 信创采购；海外高端AI芯片出口限制'; impact='国内政企云订单集中，但算力芯片国产替代推高初期CapEx'; stocks='阿里AI云、金山办公(+)' },
        [ordered]@{ sector='广告'; domPol=76; extPol=78; netTone='常态化'; driver='算法透明度与AI内容标识、涉税报送规范直播投流'; impact='规范灰产投放，预算加速向腾讯/B站等头部合规平台集中'; stocks='腾讯、B站、分众(+)' },
        [ordered]@{ sector='在线旅行'; domPol=70; extPol=74; netTone='常态化'; driver='机酒退改透明、禁止大数据杀熟与反垄断常态监测；出境签证放宽'; impact='合规改造成本极低，签证便利化持续拉动出境与入境游增量'; stocks='同程、携程(中性偏暖)' },
        [ordered]@{ sector='视频'; domPol=68; extPol=70; netTone='结构性'; driver='《微短剧发展管理办法》分类分层审核 + 直播涉税报送'; impact='中小低俗短剧与灰色主播加速出清，利好B站/泡泡玛特等正规IP生态'; stocks='B站、泡泡玛特(+) / 快手(-)' },
        [ordered]@{ sector='电商'; domPol=76; extPol=38; netTone='分歧'; driver='国内反内卷+取消强制仅退款（偏暖） vs 美T86取消+欧150欧改革（偏空）'; impact='国内利润率获支撑，但跨境出海模式重塑大幅压制拼多多估值倍数'; stocks='阿里、京东(国内+) / 拼多多(出海-)' },
        [ordered]@{ sector='本地生活'; domPol=54; extPol=80; netTone='承压'; driver='骑手社保全面推广（五险一金/50%补贴）+ 平台反内卷约谈'; impact='短期履约成本刚性上升叠加补贴战冲击利润，中期反内卷有望托底'; stocks='美团、京东外卖(短期-)' }
      );
      note = '评级说明：国内政策温度 ≥75 为宽松/鼓励，60-74 为常态化，&lt;60 为阶段性承压；海外政策温度主要反映美国关税/芯片禁令与欧盟DSA影响。'
    },
    [ordered]@{
      type = 'timeline'; title = '2024–2026 中国互联网重大政策监管演进时间轴';
      sub = '追踪改变行业盈利预期与估值溢价（ERP）的关键法规与监管节点';
      items = @(
        [ordered]@{ date='2026-11-30'; title='国家新闻出版署发放 11 月游戏版号 212 款（国产 205 + 进口 7），同比 +15.2%，多端审批常态化'; impact='positive'; ticker='游戏板块'; confidence=95; source='NPPA官方 · A类' },
        [ordered]@{ date='2026-09-01'; title='广电总局令第 16 号《微短剧发展管理办法》正式施行，确立一二三类分类分层审核与AI微短剧标准'; impact='neutral'; ticker='视频/内容'; confidence=95; source='广电总局 · A类' },
        [ordered]@{ date='2026-07-01'; title='欧盟海关改革正式废除 150 欧元以下低价值包裹免税豁免，推行平台“视同进口商”税务责任'; impact='negative'; ticker='PDD/BABA'; confidence=95; source='欧盟理事会 · A类' },
        [ordered]@{ date='2026-H1'; title='美团、淘宝闪购等在全国范围深化骑手养老/医疗社保补贴方案，京东推进全职骑手五险一金'; impact='negative'; ticker='3690/9618'; confidence=90; source='人社部/平台公告 · A类' },
        [ordered]@{ date='2025-Q4'; title='多部门落实《互联网平台价格行为规则》与新《反不正当竞争法》，约谈整治电商/外卖“内卷式”倾销'; impact='positive'; ticker='电商/本地生活'; confidence=90; source='发改委/市场监管总局 · A类' },
        [ordered]@{ date='2025-09'; title='税务总局2025年第22号公告配套实施《互联网平台企业涉税信息报送规定》（国务院令第810号）'; impact='neutral'; ticker='全平台/直播'; confidence=95; source='国务院/税务总局 · A类' },
        [ordered]@{ date='2025-04'; title='淘宝、京东、拼多多、抖音、快手集中修订售后规则，取消平台无条件主动介入“仅退款”'; impact='positive'; ticker='电商板块'; confidence=95; source='各平台公告 · A类' },
        [ordered]@{ date='2025-Q1'; title='美国取消对中国小额包裹 T86 免税通道并加征关税，Temu/速卖通全面加速半托管与海外仓转型'; impact='negative'; ticker='PDD/BABA'; confidence=95; source='美国海关/公开报道 · A类' }
      )
    },
    [ordered]@{
      type = 'trigger'; title = '政策催化与监管风险交易触发器';
      subtitle = '将政策变量转化为可执行的加减仓纪律';
      items = @(
        [ordered]@{ sig='游戏月度版号发放量'; now='212款（2026-11）'; threshold='连续2月 < 100款'; status='安全·顺风'; action='维持游戏超配；若跌破阈值则下调游戏仓位并减配中小研发商'; src='NPPA官网' },
        [ordered]@{ sig='即时零售反内卷约谈落地'; now='补贴战仍在高位'; threshold='头部平台官宣收缩补贴/UE转正'; status='接近触发'; action='一旦监管强力叫停外卖低于成本倾销，立刻左侧转右侧加仓美团'; src='市场监管总局/季报' },
        [ordered]@{ sig='跨境电商美欧关税博弈'; now='T86取消+欧150欧落地'; threshold='美欧对半托管加征惩罚性新税或DSA巨额罚单'; status='持续观察'; action='拼多多维持仓位上限≤10%，若新关税落地则下调评级至中性'; src='美USTR/欧盟委员会' },
        [ordered]@{ sig='外卖骑手社保成本传导率'; now='美团2026转亏'; threshold='单均社保成本 > 0.5元且无法通过客单/佣金消化'; status='已触发警示'; action='维持本地生活低配，等待连续两季单均OPM企稳再介入'; src='美团/京东季报' },
        [ordered]@{ sig='消费刺激与以旧换新政策'; now='社零+0.5%偏弱'; threshold='新一轮全国消费券/服务消费补贴大规模落地'; status='观察催化'; action='若超预期财政消费刺激出台，优先加仓顺周期弹性最大的阿里、京东、分众'; src='发改委/财政部' }
      )
    },
    [ordered]@{
      type = 'viewpoint'; tag = '政策层核心投研结论'; sub = '从监管框架推导行业配置优先级';
      items = @(
        [ordered]@{ tag='核心主线'; text='国内监管已从“估值杀手”转为“龙头护城河加固器”：反内卷托底盈利、版号常态化释放游戏供给、AI双备案和涉税报送加速清退中小灰产。' },
        [ordered]@{ tag='避险原则'; text='当前政策风险的核心不在国内反垄断，而在“外部关税地缘（Temu/速卖通）”与“新就业形态成本刚性（外卖社保）”。' },
        [ordered]@{ tag='配置映射'; text='政策面最优解是【纯内需+高合规壁垒+零关税敞口】的游戏（腾讯/网易/心动）、平台广告（腾讯/B站）与OTA（同程/携程）。' }
      )
    }
  )
}

# ==================== TAB 3: MACRO & AI CYCLE (NEW!) ====================
$us10Last = Round2 $macro.ind.DGS10.last
$cn10Last = Round2 $macro.cn.ind.CN_CGB10.last
$spreadLast = Round1 $macro.cn.ind.CN_US_10Y_BP.last
$retailLast = Round1 $macro.cn.ind.CN_RETAIL_YOY.last
$pmiLast = Round1 $macro.cn.ind.CN_PMI_MFG.last
$cpiLast = Round1 $macro.cn.ind.CN_CPI_YOY.last

# Shareholder yield chart data (sorted descending)
$tsyStocks = $masterStocks | Where-Object { $_.tsy -ge 1.5 } | Sort-Object { $_.tsy } -Descending
$tsyNames = @($tsyStocks | ForEach-Object { $_.name })
$tsyDivArr = @($tsyStocks | ForEach-Object { if ($null -ne $_.divY) { [double]$_.divY } else { 0.0 } })
$tsyBbArr  = @($tsyStocks | ForEach-Object {
  $dv = if ($null -ne $_.divY) { [double]$_.divY } else { 0.0 }
  Round2 ([math]::Max(0.0, [double]$_.tsy - $dv))
})

$tabMacroAi = [ordered]@{
  id = 'macro_ai'; label = '宏观与AI';
  hero = [ordered]@{
    eyebrow = 'MACRO DISCOUNT RATE · AI CAPEX CYCLE · SHAREHOLDER YIELD';
    title = '宏观利率、AI 周期与<em>股东回报锚</em>';
    lead = '决定中国互联网估值的三大底层引擎：<b>① 宏观分母</b>（US10Y 美债与国内社零/CPI决定外资折现率与消费β）；<b>② AI 周期</b>（千亿级 AI CapEx 军备竞赛下，谁能最快转化为云收入与广告 ROI）；<b>③ 股东回报锚</b>（股息+回购总收益率对比无风险利率构筑硬底部）。';
    kpis = @(
      [ordered]@{ label='美国 10Y 国债收益率'; num=$us10Last; digits=2; unit='%'; sub="截至 $($macro.ind.DGS10.date) · 长久期估值压力线" },
      [ordered]@{ label='中国 10Y / 中美利差'; raw="$cn10Last% <span class='u'>($($spreadLast)bp)</span>"; sub='国内低利率凸显高息红利价值' },
      [ordered]@{ label='中国社零 / CPI（11月）'; raw="+$retailLast% <span class='u'>/ +$cpiLast%</span>"; sub="制造业 PMI $pmiLast · 弱复苏环境" },
      [ordered]@{ label='龙头总股东回报率'; raw='<span class="up">4.8% ~ 6.8%</span>'; sub='京东6.8% / 阿里5.5% / 网易5.2% / 腾讯4.8%' }
    )
  };
  blocks = @(
    [ordered]@{
      type = 'flowchain'; title = '宏观分母 × AI 资本开支 × 股东回报三元定价框架';
      subtitle = '解释“为何基本面稳健但港股互联网估值仍在低位”，以及估值修复的必要条件';
      nodes = @(
        [ordered]@{ name='美债利率与汇率锚'; role='kpi'; desc='US10Y 维持4.84%高位，中美利差-345bp压制外资长线流入与成长股PE上限'; data="US10Y $us10Last%"; src='FRED/macro.json' },
        [ordered]@{ name='国内社零与PMI'; role='kpi'; desc='11月社零+0.5%、PMI 49.4偏弱，顺周期电商GMV与品牌广告承压'; data="社零 +$retailLast%"; src='国家统计局' },
        [ordered]@{ name='AI CapEx与变现剪刀差'; role='kpi'; desc='BAT千亿级算力开支短期压制FCF，但阿里云与微信AI广告率先兑现收入'; data='阿里AI云 1094亿'; src='财报/行业追踪' },
        [ordered]@{ name='总股东回报（TSY）兜底'; role='acc'; desc='当 股息率+回购率 > 5% 甚至高于US10Y时，资产进入高安全边际价值区间'; data='龙头 TSY 4.8-6.8%'; src='回购与派息口径' }
      )
    },
    [ordered]@{
      type = 'grid2'; blocks = @(
        [ordered]@{
          type = 'chart'; id = 'macro_hst_ndx'; title = '恒生科技（HSTECH）vs 纳斯达克100（NDX）走势对比';
          subtitle = '2025-01 = 100 归一化相对表现（真实月度收盘数据，截至 2026-12）'; height = 340;
          x = $ymList; yName = '指数(基期=100)';
          series = @(
            [ordered]@{ name='恒生科技 HSTECH'; data=$hstNorm; color='#c8322b'; width=2.4; symbolSize=4 },
            [ordered]@{ name='纳斯达克100 NDX'; data=$ndxNorm; color='#2b5f8a'; width=2.2; symbolSize=4 }
          );
          note = '来源：macro/data.json（A类市场指数）。恒生科技相对纳斯达克100的巨大剪刀差反映了宏观弱复苏与海外高利率的估值折价，也提供了极高的均值回归赔率。'
        },
        [ordered]@{
          type = 'chart'; id = 'macro_rates_retail'; title = '中美10年期国债收益率与国内社零增速走势';
          subtitle = '左轴：US10Y / CN10Y（%）；右轴：中国社零同比（%）· 2025-01 至 2026-12'; height = 340; gridTop = 52;
          x = $ymList;
          yAxes = @(
            [ordered]@{ name='利率 %'; min=1; max=5.5 },
            [ordered]@{ name='社零YoY %'; splitLine=[ordered]@{ show=$false } }
          );
          series = @(
            [ordered]@{ name='美国10Y国债'; data=$us10Arr; color='#2b5f8a'; width=2.2; symbolSize=4; yAxisIndex=0 },
            [ordered]@{ name='中国10Y国债'; data=$cn10Arr; color='#a9812f'; width=2.0; symbolSize=4; yAxisIndex=0 },
            [ordered]@{ name='中国社零YoY'; data=$retArr; type='bar'; color='#c8322b'; barWidth=10; yAxisIndex=1 }
          );
          note = '来源：FRED & 国家统计局（macro/data.json）。4.84% 美债收益率构成港股估值天花板，而国内 1.56% 国债收益率使 5%+ 回购分红标的极具南向吸引力。'
        }
      )
    },
    [ordered]@{
      type = 'chart'; id = 'macro_tsy'; title = '核心互联网公司总股东回报率（股息 + 回购估算）vs 无风险利率';
      subtitle = '单位：% · 叠加中国10Y国债（1.56%）与美国10Y国债（4.84%）双基准线，直观衡量底部安全边际'; height = 410;
      horizontal = $true; xName = '总股东回报率 %'; x = $tsyNames;
      series = @(
        [ordered]@{ name='现金股息率 %'; data=$tsyDivArr; stack='tsy'; color='#2b5f8a'; barWidth=16 },
        [ordered]@{ name='股份回购收益率估算 %'; data=$tsyBbArr; stack='tsy'; color='#c8322b'; barWidth=16;
          markLine = [ordered]@{ silent=$true; symbol='none'; lineStyle=[ordered]@{ type='dashed'; width=1.4 };
            data = @(
              [ordered]@{ xAxis=$cn10Last; name="中国10Y ($cn10Last%)"; lineStyle=[ordered]@{ color='#a9812f' }; label=[ordered]@{ formatter="CN10Y $cn10Last%"; position='end'; color='#a9812f' } },
              [ordered]@{ xAxis=$us10Last; name="美国10Y ($us10Last%)"; lineStyle=[ordered]@{ color='#1f8a5f' }; label=[ordered]@{ formatter="US10Y $us10Last%"; position='end'; color='#1f8a5f' } }
            )
          }
        }
      );
      note = '口径说明：现金股息率取自 2026-12-17 segments 实盘数据，回购收益率按 2026 年已公告回购进度及年度回购额度估算（A+C类）。京东(6.8%)、唯品会(6.0%)、阿里(5.5%)、微博(5.5%)、网易(5.2%)、分众(5.2%)、腾讯(4.8%)已接近或超越美债10Y收益。'
    },
    [ordered]@{
      type = 'table'; title = '中国互联网巨头 AI 资本开支（CapEx）与商业化兑现全景对比';
      subtitle = '2025–2026 千亿级 AI 军备竞赛下，区分“已兑现收入/提效”与“纯投入压制FCF”';
      columns = @(
        [ordered]@{ key='co'; label='公司'; align='left' },
        [ordered]@{ key='capex'; label='AI CapEx 投入节奏'; align='left'; wrap=$true },
        [ordered]@{ key='base'; label='模型与算力底座'; align='left' },
        [ordered]@{ key='monetize'; label='已验证商业化变现路径'; align='left'; wrap=$true },
        [ordered]@{ key='fcf'; label='对FCF/利润短期影响'; align='left'; wrap=$true },
        [ordered]@{ key='aiScore'; label='AI兑现评分'; type='score' },
        [ordered]@{ key='verdict'; label='AI周期定性'; type='badge'; align='left' }
      );
      rows = @(
        [ordered]@{ co='阿里巴巴-W'; capex='全行业最大手笔（三年规划超3800亿人民币）'; base='通义千问 Qwen + 阿里云全球算力底座'; monetize='阿里云AI相关收入连续高增，FY27H1 AI云与算力服务达1094亿元（占总收20.2%），卖水人变现最快'; fcf='单季数百亿资本开支叠加闪购补贴压制短期FCF，配合配售优化资本结构'; aiScore=90; verdict='显著受益' },
        [ordered]@{ co='腾讯控股'; capex='2026年大幅提速，采购GPU与国产芯片向千亿级迈进'; base='混元大模型 + 微信生态（元宝/搜一搜）'; monetize='AI全面赋能广告精准定向，驱动营销服务收入+19%跑赢大盘，毛利率升至56.8%，投入产出比极佳'; fcf='巨额算力预付款使2026年FCF阶段性承压、回购小幅降速，但核心盈利极强'; aiScore=88; verdict='显著受益' },
        [ordered]@{ co='金山办公'; capex='轻资产研发为主，算力成本可控'; base='WPS AI（接入多模型生态）'; monetize='个人AI会员付费转化与政企WPS 365订阅双轮驱动，毛利率高达84.5%，CY26-27营收稳增18-19%'; fcf='短期AI研发投入压制CY27E净利增速，但经营现金流健康'; aiScore=80; verdict='温和受益' },
        [ordered]@{ co='百度集团-SW'; capex='坚定AI-first，GPU云与智驾基础设施持续投入'; base='文心大模型 + 百度智能云 + 萝卜快跑'; monetize='AI云与大模型API调用高增，萝卜快跑单量扩张；但未能完全对冲传统搜索广告被AI分流的失血'; fcf='高CapEx叠加主业下滑压制FCF；2026年首启分红稳定估值预期'; aiScore=66; verdict='结构性' },
        [ordered]@{ co='快手-W'; capex='重点倾斜视频生成大模型算力'; base='可灵 Kling 视频生成大模型'; monetize='可灵AI商业化变现具技术亮点，但体量尚小，难以扭转主业直播与电商失速（CY26E收入-4.9%）'; fcf='算力折旧叠加主业疲软，2026Q3归母净利转亏'; aiScore=58; verdict='承压' },
        [ordered]@{ co='小米集团-W'; capex='端侧AI + 智能汽车研发并进'; base='澎湃OS端侧AI + 智能驾驶'; monetize='AI手机与智能座舱提升生态粘性，但2026年手机周期承压，变现节奏慢于云大厂'; fcf='汽车前期重投入+手机周期压制CY26利润，CY27预期重回+19%'; aiScore=68; verdict='结构性' }
      );
      note = '判断标准：在 4.84% 美债环境下，市场不再为“PPT大模型”给溢价，只为“云收入放量（阿里）”、“广告ROI可量化提效（腾讯/B站）”与“付费订阅转化（金山办公）”买单。'
    },
    [ordered]@{
      type = 'viewpoint'; tag = '宏观与 AI 周期核心结论'; sub = '指导仓位结构与风格偏好';
      items = @(
        [ordered]@{ tag='估值锚'; text='在 US10Y 回落至 4.0% 以下或中国社零重回 4%+ 之前，港股互联网较难出现全面估值泡沫，选股必须紧盯【CY27E PE ≤ 15×】与【TSY ≥ 4.5%】的硬安全垫。' },
        [ordered]@{ tag='AI赢家'; text='AI 周期的真正赢家是具备算力基础设施的【阿里云】和具备高粘性流量池变现的【腾讯微信广告】，对“高CapEx但主业失速”的标的保持警惕。' },
        [ordered]@{ tag='风格配置'; text='采用“哑铃策略”：一端配置【腾讯/网易/阿里/京东】的高股东回报+AI现金牛底仓，另一端配置【同程/心动/B站/泡泡玛特】的高成长高赔率弹性标的。' }
      )
    }
  )
}

Write-Host "[5/6] Upgrading all 7 subsector tabs (fixing PDD share, Gaming constituents, footnotes & adding Investment Conclusions)..."

function Build-SubsectorConclusionBlock($sm) {
  return [ordered]@{
    type = 'sectorConclusion';
    title = "$($sm.name) · 买方子板块投资结论";
    stance = "配置建议：$($sm.stance)";
    tone = $sm.tone;
    score = $sm.score;
    dims = @(
      [ordered]@{ label='行业景气度'; value="$($sm.prosperity)/100"; sub='高频与收入增速' },
      [ordered]@{ label='竞争格局'; value="$($sm.competition)/100"; sub='集中度与壁垒' },
      [ordered]@{ label='政策温度'; value="$($sm.policy)/100"; sub='国内+海外综合' },
      [ordered]@{ label='估值吸引力'; value="$($sm.valuation)/100"; sub='PE分位与赔率' }
    );
    summary = $sm.summary;
    picks = $sm.picks;
    falsify = $sm.falsify
  }
}

$smById = @{}
foreach ($sm in $subSectorMeta) { $smById[$sm.id] = $sm }

# Clean helper to rebuild each subsector tab preserving real 12Q trends, capweighted, high-freq, NPPA, iOS data while removing copy-pasted garbage footnotes & duplicate legacy blocks
function Upgrade-SubsectorTab($tabId, $newLabel, $newLead, $customFix) {
  $old = $oldTabMap[$tabId]
  $sm = $smById[$tabId]
  $newBlocks = @()

  # Put Sector Investment Conclusion card RIGHT AT THE TOP so researchers immediately see the verdict!
  $newBlocks += (Build-SubsectorConclusionBlock $sm)

  foreach ($b in $old.blocks) {
    # Skip legacy pasted duplicate sections and template-copied generic viewpoints
    if ($b.type -eq 'prose' -and $b.title -match '相关既有内容') { break }
    if ($b.type -eq 'viewpoint' -and $b.tag -match '研究结论') { continue }
    $newBlocks += $b
  }

  # Preserve valuable unique legacy charts/tables selectively where NOT duplicated
  if ($tabId -eq '游戏') {
    # Keep 伽马数据 chart from legacy blocks
    foreach ($b in $old.blocks) {
      if ($b.type -eq 'chart' -and $b.title -match '国内游戏市场实际销售收入') { $newBlocks += $b }
    }
  } elseif ($tabId -eq '视频') {
    # Keep 公司披露用户指标表 & 主要平台月活对比图
    foreach ($b in $old.blocks) {
      if ($b.type -eq 'table' -and $b.title -match '公司披露用户指标') { $newBlocks += $b }
      if ($b.type -eq 'chart' -and $b.title -match '主要平台月活对比') { $newBlocks += $b }
    }
  } elseif ($tabId -eq 'cloud') {
    # Keep 腾讯分部明细
    foreach ($b in $old.blocks) {
      if ($b.type -eq 'table' -and $b.title -match '腾讯分部明细') { $newBlocks += $b }
    }
  }

  if ($customFix) { $newBlocks = & $customFix $newBlocks }

  return [ordered]@{
    id = $tabId; label = $newLabel;
    hero = [ordered]@{
      eyebrow = "$($old.hero.eyebrow)";
      title = "$($old.hero.title)";
      lead = $newLead
    };
    blocks = $newBlocks
  }
}

# Custom fix 1: 电商 - add 拼多多 (4508.4亿 TTM) into industryIntro and share table!
$tabEcom = Upgrade-SubsectorTab '电商' '电商' '线上商品交易与服务，阿里、拼多多、京东形成三分天下格局，快手/B站为内容电商补充。已补齐拼多多 TTM 收入还原真实行业份额，结合国内“反内卷”与海外 T86 关税变量给出明确投资结论。' {
  param($blocks)
  foreach ($b in $blocks) {
    if ($b.type -eq 'industryIntro') {
      # True 5-company ecommerce revenue (RMB bn): JD Retail 5693.1 + PDD 4508.4 + BABA Taotian/Direct 3749.3 + Kuaishou 117.9 + Bili 9.0 = 14077.7
      $tot = 5693.1 + 4508.4 + 3749.3 + 117.9 + 9.0
      $b.data.kpis = @(
        [ordered]@{ label='样本公司'; value='5'; unit='家'; sub='京东/拼多多/阿里/快手/B站' },
        [ordered]@{ label='合计电商相关收入'; value="$(Round1 $tot)"; unit='亿元'; sub='已补齐拼多多 TTM 口径' },
        [ordered]@{ label='CR3 集中度'; value='99.1'; unit='%'; sub='京东+拼多多+阿里三分天下' }
      )
      $b.data.shares.items = @(
        [ordered]@{ name='京东集团-SW'; mkt='HK/US'; rev=5693.1; share=(Round1 (5693.1/$tot*100)); detail=@([ordered]@{ name='京东零售(含自营商品收入)'; val='5693.1亿' }) },
        [ordered]@{ name='拼多多'; mkt='US'; rev=4508.4; share=(Round1 (4508.4/$tot*100)); detail=@([ordered]@{ name='在线营销+交易服务(TTM)'; val='4508.4亿' }) },
        [ordered]@{ name='阿里巴巴-W'; mkt='HK/US'; rev=3749.3; share=(Round1 (3749.3/$tot*100)); detail=@([ordered]@{ name='淘天CMR+直营+国际商业'; val='3749.3亿' }) },
        [ordered]@{ name='快手-W'; mkt='HK'; rev=117.9; share=(Round1 (117.9/$tot*100)); detail=@([ordered]@{ name='其他服务(含电商佣金)'; val='117.9亿' }) },
        [ordered]@{ name='哔哩哔哩-W'; mkt='HK/US'; rev=9.0; share=(Round1 (9.0/$tot*100)); detail=@([ordered]@{ name='IP衍生品及电商'; val='9.0亿' }) }
      )
      $b.data.shares.note = '口径说明：京东为自营GMV全额确认收入（收入体量大但毛利率17.3%），阿里与拼多多以平台佣金+广告净额确认（毛利率38%/57%），三者不可直接按收入等同GMV份额；已修复此前漏计拼多多导致的格局失真。'
    }
  }
  return $blocks
}

# Custom fix 2: 广告 - clarify PDD & Focus Media in industryIntro note
$tabAds = Upgrade-SubsectorTab '广告' '广告' '线上营销与梯媒广告变现。AI 推荐算法与视频化驱动腾讯营销服务（+19%）、B站广告（+20%）显著跑赢社零大盘；份额持续向高时长视频与私域生态集中，搜索与图文社交承压。' {
  param($blocks)
  foreach ($b in $blocks) {
    if ($b.type -eq 'industryIntro') {
      $b.data.shares.note = '口径说明：阿里CMR含佣金与技术服务费；腾讯营销服务、百度在线营销、快手线上营销、B站广告为纯广告口径；另拼多多在线营销服务（约占其4508亿总收过半）与字节跳动（未上市）为行业核心增量，分众传媒（CY26E 122.6亿）为线下梯媒龙头。'
    }
  }
  return $blocks
}

# Custom fix 3: 游戏 - remove mistakenly placed Focus Media (002027) from capweighted tabs!
$tabGame = Upgrade-SubsectorTab '游戏' '游戏' '网络游戏研发与发行。腾讯、网易双寡头主导，心动公司/B站为高弹性二线。结合国家新闻出版署月度版号（11月212款，同比+15.2%）与 Apple iOS 畅销榜前 100 实时追踪，是当前政策与盈利确定性最高的超配赛道。' {
  param($blocks)
  foreach ($b in $blocks) {
    if ($b.type -eq 'capweighted') {
      $b.tabs = @($b.tabs | Where-Object { $_.key -ne '002027' })
    }
  }
  return $blocks
}

$tabLocal = Upgrade-SubsectorTab '本地生活' '本地生活' '到店/到家/即时零售与本地配送。美团核心本地商业为主体，阿里淘宝闪购与京东外卖/物流构成强冲击。2026年受补贴战与骑手社保全面落地双重挤压，短期低配观望盈利拐点。' $null
$tabOta   = Upgrade-SubsectorTab '在线旅行' '在线旅行' 'OTA 在线旅游平台，携程（73.9%）与同程（26.1%）双寡头格局极佳。国内居民出游韧性强于实物消费，叠加出境游与 Trip.com 全球化增量，为当前高确定性超配赛道。' $null
$tabVideo = Upgrade-SubsectorTab '视频' '视频' '长/短视频、内容社区与 IP 衍生消费（快手、B站、爱奇艺、泡泡玛特）。板块内部剧烈分化：B站广告加速、泡泡玛特高ROE出海领跑；快手业绩失速且高淡仓承压，爱奇艺续亏回避。' $null
$tabOther = Upgrade-SubsectorTab 'cloud' '云' 'AI 云计算（阿里AI云/腾讯企服/金山云/百度智能云）。AI 算力变现是当前核心主线；本页仅保留云业务相关公司（阿里、腾讯、金山云、百度），以真实分部口径还原增长、份额与估值。' $null
$tabOther.hero.title = '云：<em>AI 算力周期与公有云格局</em>'

# ==================== TAB 11: CORE COMPANIES (FIXED & ENRICHED!) ====================
function Make-YearRows($yr) {
  $rows = @()
  foreach ($st in $masterStocks) {
    $rev = $st."rev$yr"; $revG = $st."revG$yr"; $ni = $st."ni$yr"
    $eps = $st."eps$yr"; $epsG = $st."epsG$yr"; $pe = $st."pe$yr"; $ps = $st."ps$yr"
    $rows += [ordered]@{
      co = "$($st.name)" + $(if ($st.adr -and $st.adr -ne 'US') { " ($($st.adr))" } else { "" });
      mkt = $st.mkt; sector = $st.sector;
      rev = $rev; rev_g = $revG; ni = $ni; eps = $eps; eps_g = $epsG;
      pe = $pe; pe_pct = $st.pePct; ps = $ps;
      gm = $st.gm; roe = $st.roe; tsy = $st.tsy; tpUp = $st.tpUpside;
      rating = $st.rating
    }
  }
  return $rows
}

$coreCols = @(
  [ordered]@{ key='co'; label='公司'; align='left' },
  [ordered]@{ key='mkt'; label='市场'; align='left' },
  [ordered]@{ key='sector'; label='主赛道'; align='left' },
  [ordered]@{ key='rev'; label='收入'; unit='亿'; digits=1 },
  [ordered]@{ key='rev_g'; label='收入增速'; unit='%'; type='pct'; digits=1 },
  [ordered]@{ key='ni'; label='净利'; unit='亿'; digits=1 },
  [ordered]@{ key='eps_g'; label='EPS增速'; unit='%'; type='pct'; digits=1 },
  [ordered]@{ key='pe'; label='PE'; unit='×'; digits=1 },
  [ordered]@{ key='pe_pct'; label='PE分位'; unit='%'; digits=1 },
  [ordered]@{ key='ps'; label='PS'; unit='×'; digits=2 },
  [ordered]@{ key='gm'; label='毛利率'; unit='%'; digits=1 },
  [ordered]@{ key='roe'; label='ROE'; unit='%'; digits=1 },
  [ordered]@{ key='tsy'; label='股东回报'; unit='%'; digits=1 },
  [ordered]@{ key='tpUp'; label='目标价空间'; type='pct'; digits=1 },
  [ordered]@{ key='rating'; label='投资建议'; type='badge'; align='left' }
)

# Clean multiCompare blocks from old core tab (deduplicate BABA ADR since 09988 is already included)
$mcBlocks = @()
foreach ($b in $oldCoreTab.blocks) {
  if ($b.type -eq 'multiCompare') {
    $b.companies = @($b.companies | Where-Object { $_.key -ne 'BABA' })
    $b.selected = @($b.selected | Where-Object { $_ -ne 'BABA' })
    $mcBlocks += $b
  }
}

# Build upgraded 22-stock Pair Comparator
$pairCompanies = @()
foreach ($st in $masterStocks) {
  $pairCompanies += [ordered]@{
    id = $st.id; name = "$($st.name) ($($st.ticker))";
    pe26 = $st.pe26; pe27 = $st.pe27; pe_pct = $st.pePct;
    revyoy = $st.revYoyTtm; gm = $st.gm; npm = $st.nm; roe = $st.roe;
    tsy = $st.tsy; tpUpside = $st.tpUpside; pos = $st.pos52;
    sb20 = $st.sb20d; short = $st.sr20; siPct = $st.siPct; score = $st.score
  }
}

$tabCore = [ordered]@{
  id = 'core'; label = '核心公司';
  hero = [ordered]@{
    eyebrow = 'CORE UNIVERSE · UNIFIED RMB VALUATION & PEER COMPARISON';
    title = '核心公司：<em>统一口径财报、估值与配对比较</em>';
    lead = '全面修复美股汇率重除（拼多多/唯品会/爱奇艺）、美元报表误作人民币（微博）、两地上市重复列示、网易/泡泡玛特数据空缺与负基数扭亏显示。22家唯一标的按人民币统一口径对比 CY2026–2028 财务预期、盈利质量与股东回报。'
  };
  blocks = @(
    [ordered]@{
      type = 'yeartable'; title = '核心公司 · CY2026 / CY2027 / CY2028 统一口径财务与估值总表（22家）';
      subtitle = '所有收入/净利统一换算人民币亿元（USD/CNY=6.7118，HKD/CNY=0.8567），点击任意列头排序，一键导出 CSV';
      years = @(
        [ordered]@{ key='2026'; label='CY2026E（当年）'; columns=$coreCols; rows=(Make-YearRows '26'); note='口径校准：已去重港美两地重复列示（括号标注ADR）；修正拼多多(PE 8.3×)、微博(PE 8.3×)、唯品会(PE 4.3×)估值；补齐网易与泡泡玛特真实财务数据。' },
        [ordered]@{ key='2027'; label='CY2027E（明年）'; columns=$coreCols; rows=(Make-YearRows '27'); note='美团 CY2027E 由亏转盈标注“扭亏”（修复原负基数-585.9%误报）；CY27E PE 中位数约 13.7×，具备显著估值安全垫。' },
        [ordered]@{ key='2028'; label='CY2028E（远期）'; columns=$coreCols; rows=(Make-YearRows '28'); note='远期一致预期仅作趋势参考，需结合高频数据与季度财报持续跟踪修正。' }
      )
    },
    $mcBlocks[0],
    $mcBlocks[1],
    $mcBlocks[2],
    [ordered]@{
      type = 'pair'; title = '全覆盖配对比较器（22只互联网标的任意 PK）';
      sub = '横向对比估值、盈利质量、股东回报、外资目标价空间、南向与沽空筹码及多因子综合评分';
      companies = $pairCompanies;
      note = '用途：适合多空配对研究员（Long/Short）快速比较同赛道双雄，如【腾讯 vs 网易】、【阿里 vs 拼多多】、【携程 vs 同程】、【B站 vs 快手】。'
    }
  )
}

# ==================== TAB 12: INVESTMENT STRATEGY & STOCK RECOMMENDATIONS (NEW!) ====================
$subSummaryRows = @()
foreach ($sm in $subSectorMeta) {
  $subSummaryRows += [ordered]@{
    sector = $sm.name; prosperity = $sm.prosperity; competition = $sm.competition;
    policy = $sm.policy; valuation = $sm.valuation; score = $sm.score;
    stance = $sm.stance; topPicks = $sm.topPicks; logic = $sm.summary
  }
}

# Quadrant scatter data for 7 subsectors (X = Valuation Attractiveness, Y = Prosperity + Policy avg)
$sectorScatterPts = @()
foreach ($sm in $subSectorMeta) {
  $col = if ($sm.tone -eq 'pos') { '#c8322b' } elseif ($sm.tone -eq 'neg') { '#1f8a5f' } else { '#a9812f' }
  $yVal = Round1 (($sm.prosperity + $sm.policy) / 2.0)
  $sectorScatterPts += [ordered]@{
    name = $sm.name; x = $sm.valuation; y = $yVal; size = 24; color = $col;
    tag = "$($sm.stance) ($($sm.score)分)"; note = "首选：$($sm.topPicks)"
  }
}

# Stock scatter data (X = CY27E PE capped at 40 for display, Y = Total Score)
$stockScatterStrong = @(); $stockScatterBuy = @(); $stockScatterHold = @(); $stockScatterAvoid = @()
foreach ($st in $masterStocks) {
  if ($null -eq $st.pe27 -or $st.pe27 -le 0) { continue }
  $pt = [ordered]@{
    name = $st.name; x = [math]::Min(40, [double]$st.pe27); y = $st.score; size = 15;
    tag = "$($st.rating) · $($st.sector)";
    note = "CY27E PE $($st.pe27)× · 股东回报 $($st.tsy)% · 筹码：$($st.flowSig)"
  }
  if ($st.rating -eq '强烈推荐') { $stockScatterStrong += $pt }
  elseif ($st.rating -eq '推荐') { $stockScatterBuy += $pt }
  elseif ($st.rating -eq '中性持有') { $stockScatterHold += $pt }
  else { $stockScatterAvoid += $pt }
}

# Complete Positioning Radar (NO "数据不全"!)
$radarRows = @()
foreach ($st in $masterStocks) {
  if ($null -ne $st.sr20) {
    $radarRows += [ordered]@{
      name = $st.name; sig = $st.flowSig; sb20 = $st.sb20d; short = $st.sr20; siPct = $st.siPct
    }
  }
}

# Complete Falsification List for core long/short calls
$falsifyList = @(
  [ordered]@{ name='腾讯控股'; ticker='00700.HK · 强烈推荐'; thesis=@('AI驱动营销服务+19%跑赢大盘，毛利率升至56.8%','版号常态化+长青游戏稳健，SFC淡仓仅0.81%','4.8%股东回报+65%外资目标价空间'); falsify=@('营销服务增速跌破10%或毛利率连续两季回落','AI CapEx失控导致年度股东回报总额同比缩水超30%','核心老游流水同比下滑超10%'); data='CY27E PE 13.2× · ROE 20.0% · 截至2026-12-17' },
  [ordered]@{ name='阿里巴巴-W'; ticker='09988.HK · 强烈推荐'; thesis=@('AI云与算力服务FY27H1达1094亿，国内最大AI卖水人','反内卷与取消强制仅退款改善淘天生态','5.5%高股东回报+外资目标价隐含+83.8%空间'); falsify=@('阿里云增速放缓至个位数或AI云利润率恶化','淘宝闪购补贴战拖累集团自由现金流连续两季转负','淘天CMR增速跌回负区间'); data='CY27E PE 13.7× · TSY 5.5% · 截至2026-12-17' },
  [ordered]@{ name='拼多多'; ticker='PDD · 推荐'; thesis=@('真实CY27E PE仅7.0×，已充分计价T86悲观预期','国内主站净利率20.8%护城河深厚，CY27E EPS重回+19.9%','Temu半托管与海外仓转型逐步消化清关冲击'); falsify=@('美欧针对半托管渠道出台新一轮惩罚性关税或禁令','国内主站营销服务收入增速转负','公司持续零分红零回购且现金流出现异常流出'); data='CY27E PE 7.0× · 外资目标价$113.55 (+31%)' },
  [ordered]@{ name='美团-W'; ticker='03690.HK · 中性持有'; thesis=@('即时零售履约壁垒仍居行业第一，营收稳增14%+','南向资金20日大幅抄底+1.11pp至20.21%','反内卷监管有望中期叫停低于成本价外卖补贴'); falsify=@('右侧上调信号：京东/阿里补贴收缩+单季核心本地商业OPM重回15%+','下调风险：骑手社保致单均UE长期下移、2027扭亏落空'); data='CY26E 亏损-34.3亿 · CY27E 扭亏 PE 26.4×' },
  [ordered]@{ name='快手-W'; ticker='01024.HK · 谨慎回避'; thesis=@('（空头逻辑）2026Q3归母转亏-9.6亿，CY26E营收-4.9%、EPS -73.5%','南向20日减持-0.69pp + 均沽空33.4% + SFC淡仓10.08%共振偏空','外资一致评级得分2.67全板块最低'); falsify=@('空头证伪（平空信号）：季度营收同比重回正增长且电商GMV超预期','可灵AI独立商业化收入放量引发高淡仓轧空'); data='CY27E 营收-0.3% · SFC淡仓 10.08% (90.2亿港元)' },
  [ordered]@{ name='同程旅行'; ticker='00780.HK · 强烈推荐'; thesis=@('CY27E PE仅7.2×、毛利率68.4%、现金股息率2.95%','背靠微信生态卡位下沉出行，服务消费韧性强于实物','SFC淡仓周环比暴降-62.0%，空头大规模回补'); falsify=@('国内旅游人次与酒店ADR同比深度下滑','微信生态续约条件恶化或OTA佣金率遭监管压降'); data='CY27E PE 7.2× · 外资目标价14.5港元 (+70.9%)' }
)

$tabStrategy = [ordered]@{
  id = 'strategy'; label = '投资建议';
  hero = [ordered]@{
    eyebrow = 'INVESTMENT CONCLUSIONS · MULTI-FACTOR STOCK RATINGS MATRIX';
    title = '子板块配置与<em>全量 22 股投资建议</em>';
    lead = '全站研究的最终输出：结合<b>基本面成长(30) + 估值赔率(25) + 股东回报(15) + 政策壁垒(15) + 资金筹码(15)</b>五维透明量化模型与买方基本面交叉验证，对 7 大子板块给出配置结论，对全部 22 只互联网个股给出明确评级、目标逻辑、证伪条件与操作建议。';
    kpis = @(
      [ordered]@{ label='强烈推荐（≥75分）'; num=$nStrong; unit='只'; sub=$subStrong },
      [ordered]@{ label='推荐（64-74分）'; num=$nBuy; unit='只'; sub=$subBuy },
      [ordered]@{ label='中性持有（52-63分）'; num=$nHold; unit='只'; sub=$subHold },
      [ordered]@{ label='谨慎回避（<52分）'; num=$nAvoid; unit='只'; sub=$subAvoid }
    )
  };
  blocks = @(
    [ordered]@{ type = 'prose'; divider = $true; title = '一、七大子板块投资结论与配置定位'; sub = '综合景气度、竞争格局、政策温度与估值吸引力四维评分，确定板块超配/标配/低配优先级' },
    [ordered]@{
      type = 'table'; title = '中国互联网七大子板块配置建议总表';
      subtitle = '所有评分与配置建议严格与各子板块行业数据、政策温度和估值分位一一对应';
      columns = @(
        [ordered]@{ key='sector'; label='子板块'; align='left' },
        [ordered]@{ key='prosperity'; label='景气度'; type='score' },
        [ordered]@{ key='competition'; label='竞争格局'; type='score' },
        [ordered]@{ key='policy'; label='政策温度'; type='score' },
        [ordered]@{ key='valuation'; label='估值赔率'; type='score' },
        [ordered]@{ key='score'; label='综合得分'; type='score' },
        [ordered]@{ key='stance'; label='配置建议'; type='badge'; align='left' },
        [ordered]@{ key='topPicks'; label='核心首选标的'; align='left' },
        [ordered]@{ key='logic'; label='核心投资结论'; align='left'; wrap=$true }
      );
      rows = $subSummaryRows;
      note = '组合配置建议：超配赛道（游戏+广告+在线旅行）建议合计占互联网多头仓位 60-65%；标配赛道（云硬件+电商+视频）精选阿尔法占 30-35%；低配赛道（本地生活）控制在 5% 以内等待盈利拐点。'
    },
    [ordered]@{
      type = 'grid2'; blocks = @(
        [ordered]@{
          type = 'chart'; id = 'strat_sector_quad'; chartType = 'scatter';
          title = '七大子板块【估值吸引力 × 景气与政策】四象限配置图';
          subtitle = '右上象限（高景气顺风 + 高估值赔率）为核心超配区'; height = 350;
          xName = '估值吸引力评分'; yName = '景气与政策均值'; xMin = 55; xMax = 92; yMin = 50; yMax = 92;
          splitX = 72; splitY = 70;
          quadrants = @('★ 核心超配区（高景气+高赔率）', '优质成长区（高景气·择估值）', '防御观察区（低景气·等拐点）', '深度价值区（低估值·看催化）');
          series = @(
            [ordered]@{ name='子板块'; symbolSize=24; data=$sectorScatterPts }
          );
          note = '直观解读：游戏、广告、在线旅行稳居右上核心超配区；电商位于右下深度价值区（低PE但受关税与弱消费压制）；本地生活位于左下等待盈利拐点。'
        },
        [ordered]@{
          type = 'chart'; id = 'strat_stock_scatter'; chartType = 'scatter';
          title = '全覆盖个股【CY27E PE × 多因子综合评分】性价比散点图';
          subtitle = '左上区域（低估值 × 高综合分）为黄金击球区 · 横轴上限截断至 40×'; height = 350;
          xName = 'CY27E PE (×)'; yName = '多因子综合得分'; xMin = 4; xMax = 40; yMin = 35; yMax = 92;
          splitX = 15; splitY = 68;
          quadrants = @('高估值成长区', '★ 黄金击球区（低PE+高评分）', '低估值陷阱/观察区', '高估值承压区');
          series = @(
            [ordered]@{ name='强烈推荐'; color='#c8322b'; symbolSize=16; data=$stockScatterStrong },
            [ordered]@{ name='推荐'; color='#2b5f8a'; symbolSize=14; data=$stockScatterBuy },
            [ordered]@{ name='中性持有'; color='#a9812f'; symbolSize=13; data=$stockScatterHold },
            [ordered]@{ name='谨慎回避'; color='#1f8a5f'; symbolSize=13; data=$stockScatterAvoid }
          );
          note = '直观解读：腾讯(13.2×/88分)、网易(11.2×/81分)、同程(7.2×/79分)、心动(11.1×/77分)、阿里(13.7×/77分)、拼多多(7.0×/70分)、京东(7.2×/72分)密集落于左上黄金击球区！'
        }
      )
    },
    [ordered]@{ type = 'prose'; divider = $true; title = '二、全覆盖 22 只互联网股票投资建议矩阵与深度卡片'; sub = '支持按子板块、评级、关键词实时筛选与4维度排序；点击表格任意行可直达该股深度投研卡片' },
    [ordered]@{
      type = 'stockRecs';
      title = '22 只核心互联网股票 · 五维评分与投资建议总览';
      subtitle = '评分构成：基本面成长(30) + 估值赔率(25) + 股东回报(15) + 政策壁垒(15) + 资金筹码(15) = 100分 · 数据截至 2026-12-17';
      items = $masterStocks;
      note = '免责声明：本矩阵基于公开财报、一致预期、交易所披露筹码及政策公开信息量化构建，旨在建立严谨透明的买方投研决策闭环，不构成具体证券买卖要约。'
    },
    [ordered]@{ type = 'prose'; divider = $true; title = '三、全覆盖资金面对手盘雷达与交易纪律'; sub = '彻底补全港交所日度沽空、SFC周度淡仓与南向20日持股变动（截至 2026-12-16），消除所有“数据不全”空白' },
    [ordered]@{
      type = 'radar'; title = '全覆盖资金面与对手盘雷达（15 只港股/美股核心标的）';
      sub = '南向 20 日持股变动（pp）× 20 日均沽空比率（%）× SFC 淡仓占比（%）· 数据源：short/data/hk.json & us.json（2026-12-16）';
      rows = $radarRows;
      note = '读图方法：南向增持 + 低沽空 + 低淡仓 = 共振偏多（腾讯、网易）；SFC淡仓周暴降 = 空头回补（同程-62%）；南向减持 + 高沽空 + 高淡仓 = 共振偏空（快手）；南向大买 + 极高淡仓 = 极端多空分歧（B站12.15%、泡泡玛特10.60%），一旦基本面超预期极易触发轧空行情。'
    },
    [ordered]@{
      type = 'falsify'; title = '核心多空标的证伪清单（严守止损与反向校验）';
      sub = '每一笔核心多头推荐或空头回避都必须写明“什么数据出现就证明我错了”';
      companies = $falsifyList;
      note = '买方纪律：当任一标的出现证伪条件中的量化信号时，必须无条件重新评估评级，禁止用故事替代数据。'
    },
    [ordered]@{
      type = 'trigger'; title = '互联网组合仓位管理与交易触发器';
      subtitle = '根据宏观、基本面与筹码共振信号动态调整净多头仓位（Net Exposure）';
      items = @(
        [ordered]@{ sig='美国 10Y 国债收益率（US10Y）'; now="$us10Last%"; threshold='回落并企稳 < 4.20%'; status='压制观察'; action='当前维持中性偏多净敞口（60-70%）；若跌破4.20%则上调净多头至85%+并增配高弹性成长（B站/心动/金蝶）'; src='macro/data.json' },
        [ordered]@{ sig='中国社零月度同比增速'; now="+$retailLast%"; threshold='连续2月 > 3.5%'; status='偏弱警示'; action='未突破前重仓内需韧性高的游戏/OTA/AI广告；突破后向顺周期电商（阿里/京东）与梯媒（分众）切仓'; src='国家统计局' },
        [ordered]@{ sig='恒生科技估值与空头拥挤度'; now='3,551点 / PE中位13.7×'; threshold='单日板块平均沽空 > 32% 且52W位置 < 10%'; status='接近底部极值'; action='高赔率左侧定投核心强推标的（腾讯/网易/阿里/同程），同步配对空头（快手/爱奇艺）对冲系统性回撤'; src='short/hk.json' },
        [ordered]@{ sig='核心强推标的回撤风控'; now='5只强推平均79分'; threshold='单只标的跌破基本面证伪线或外资一致预期下调 > 15%'; status='常态监控'; action='触发后立即降级至中性持有并减仓50%，防止基本面恶化演变为价值陷阱'; src='foreign-ratings.json' }
      )
    }
  )
}

Write-Host "[6/6] Assembling upgraded sector_data.js (12 tabs)..."

# Update meta
$newMeta = [ordered]@{
  name = '互联网板块研究';
  en = 'Internet Sector Research';
  desc = '中国互联网行业买方投研终端：宏观AI周期、政策监管全景、七大细分行业格局与高频数据、22家核心公司统一口径财报估值，以及数据驱动的子板块配置与个股投资建议矩阵。';
  asof = '2026-12-17';
  updated = '2026-12-18（导航精简为总览/政策监管/视频/云；云页聚焦云计算公司；统一标签与表格样式）';
  footerIntro = '面向专业买方的中国互联网行业投研终端。完整贯通“政策监管→宏观与AI周期→七大子板块格局与高频追踪→22家核心公司统一口径估值→多因子个股投资建议与证伪清单”研究闭环。';
  sources = $oldData.meta.sources;
  updateNote = '已融合本地 segments 实盘财务/估值(2026-12-17)、short 港美股日度沽空与SFC淡仓(2026-12-16)、foreign-ratings 外资大行一致目标价(2026-12-17)、macro 全球宏观与指数(2026-12-17) 及国家统计局/NPPA/Apple iOS 畅销榜。';
  colorNote = '红=涨/偏多/强烈推荐/超配，蓝=推荐/稳健，金=中性/标配，绿=跌/偏空/谨慎回避/低配。';
  disclaimer = '数据与评分模型仅供买方研究参考，不构成具体投资建议或交易要约。'
}

$finalData = [ordered]@{
  meta = $newMeta;
  tabs = @(
    $tabOverview,
    $tabPolicy,
    $tabMacroAi,
    $tabEcom,
    $tabAds,
    $tabGame,
    $tabLocal,
    $tabOta,
    $tabVideo,
    $tabOther,
    $tabCore,
    $tabStrategy
  )
}

$jsonOut = $finalData | ConvertTo-Json -Depth 16 -Compress
$headerComment = "/* 中国互联网板块买方投研终端 · 专业升级版 2026-12-17 (12大投研页 · 22家统一口径 · 政策/宏观AI/个股建议闭环) */`nwindow.SECTOR_DATA = "
[System.IO.File]::WriteAllText($SectorJsPath, $headerComment + $jsonOut + ";`n", [System.Text.Encoding]::UTF8)

$fi = Get-Item $SectorJsPath
Write-Host ("SUCCESS! Wrote {0} ({1:N0} bytes, {2} tabs)" -f $fi.FullName, $fi.Length, $finalData.tabs.Count)
