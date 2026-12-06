#!/usr/bin/env python3
"""Curated GICS sub-industry universes for the multi-market crowding terminal.

Each universe maps code -> (name, GICS sub-industry, GICS sector).
US symbols are resolved to their Tencent ticker (.OQ / .N) at build time.
CN symbols map to sh/sz prefix by code.
"""

# ---------------------------------------------------------------------------
# US equities — GICS sub-industry universe
# code: (name, sub-industry, sector)
# ---------------------------------------------------------------------------
US_RAW = {
    # Software
    "MSFT": ("Microsoft", "Software", "Information Technology"),
    "ORCL": ("Oracle", "Software", "Information Technology"),
    "CRM": ("Salesforce", "Software", "Information Technology"),
    "ADBE": ("Adobe", "Software", "Information Technology"),
    "NOW": ("ServiceNow", "Software", "Information Technology"),
    "INTU": ("Intuit", "Software", "Information Technology"),
    "PANW": ("Palo Alto Networks", "Software", "Information Technology"),
    "CRWD": ("CrowdStrike", "Software", "Information Technology"),
    "SNOW": ("Snowflake", "Software", "Information Technology"),
    "DDOG": ("Datadog", "Software", "Information Technology"),
    "NET": ("Cloudflare", "Software", "Information Technology"),
    "WDAY": ("Workday", "Software", "Information Technology"),
    # Semiconductors & Semiconductor Equipment
    "NVDA": ("NVIDIA", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "AVGO": ("Broadcom", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "AMD": ("AMD", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "INTC": ("Intel", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "QCOM": ("Qualcomm", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "TXN": ("Texas Instruments", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "MU": ("Micron", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "AMAT": ("Applied Materials", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "LRCX": ("Lam Research", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "KLAC": ("KLA", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "MRVL": ("Marvell", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "ON": ("ON Semiconductor", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "ARM": ("Arm Holdings", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    # Interactive Media & Services
    "GOOGL": ("Alphabet A", "Interactive Media & Services", "Communication Services"),
    "GOOG": ("Alphabet C", "Interactive Media & Services", "Communication Services"),
    "META": ("Meta Platforms", "Interactive Media & Services", "Communication Services"),
    "SNAP": ("Snap", "Interactive Media & Services", "Communication Services"),
    "PINS": ("Pinterest", "Interactive Media & Services", "Communication Services"),
    "RDDT": ("Reddit", "Interactive Media & Services", "Communication Services"),
    # Technology Hardware, Storage & Peripherals
    "AAPL": ("Apple", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "DELL": ("Dell Technologies", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "HPQ": ("HP", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "HPE": ("Hewlett Packard Enterprise", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "STX": ("Seagate", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "WDC": ("Western Digital", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    "NTAP": ("NetApp", "Technology Hardware, Storage & Peripherals", "Information Technology"),
    # Communications Equipment
    "CSCO": ("Cisco", "Communications Equipment", "Information Technology"),
    "ANET": ("Arista Networks", "Communications Equipment", "Information Technology"),
    "JNPR": ("Juniper Networks", "Communications Equipment", "Information Technology"),
    "ZM": ("Zoom", "Communications Equipment", "Information Technology"),
    # Banks
    "JPM": ("JPMorgan Chase", "Banks", "Financials"),
    "BAC": ("Bank of America", "Banks", "Financials"),
    "WFC": ("Wells Fargo", "Banks", "Financials"),
    "C": ("Citigroup", "Banks", "Financials"),
    "USB": ("U.S. Bancorp", "Banks", "Financials"),
    "PNC": ("PNC Financial", "Banks", "Financials"),
    "TFC": ("Truist Financial", "Banks", "Financials"),
    # Capital Markets
    "GS": ("Goldman Sachs", "Capital Markets", "Financials"),
    "MS": ("Morgan Stanley", "Capital Markets", "Financials"),
    "BLK": ("BlackRock", "Capital Markets", "Financials"),
    "SCHW": ("Charles Schwab", "Capital Markets", "Financials"),
    "CME": ("CME Group", "Capital Markets", "Financials"),
    "ICE": ("Intercontinental Exchange", "Capital Markets", "Financials"),
    "SPGI": ("S&P Global", "Capital Markets", "Financials"),
    "MCO": ("Moody's", "Capital Markets", "Financials"),
    # Insurance
    "BRK.B": ("Berkshire Hathaway B", "Insurance", "Financials"),
    "AIG": ("American International Group", "Insurance", "Financials"),
    "MET": ("MetLife", "Insurance", "Financials"),
    "PRU": ("Prudential Financial", "Insurance", "Financials"),
    "ALL": ("Allstate", "Insurance", "Financials"),
    "TRV": ("Travelers", "Insurance", "Financials"),
    "CB": ("Chubb", "Insurance", "Financials"),
    # Consumer Finance
    "AXP": ("American Express", "Consumer Finance", "Financials"),
    "COF": ("Capital One", "Consumer Finance", "Financials"),
    "SYF": ("Synchrony Financial", "Consumer Finance", "Financials"),
    # Pharmaceuticals
    "LLY": ("Eli Lilly", "Pharmaceuticals", "Health Care"),
    "PFE": ("Pfizer", "Pharmaceuticals", "Health Care"),
    "MRK": ("Merck", "Pharmaceuticals", "Health Care"),
    "ABBV": ("AbbVie", "Pharmaceuticals", "Health Care"),
    "JNJ": ("Johnson & Johnson", "Pharmaceuticals", "Health Care"),
    "BMY": ("Bristol-Myers Squibb", "Pharmaceuticals", "Health Care"),
    # Biotechnology
    "GILD": ("Gilead Sciences", "Biotechnology", "Health Care"),
    "REGN": ("Regeneron", "Biotechnology", "Health Care"),
    "VRTX": ("Vertex Pharmaceuticals", "Biotechnology", "Health Care"),
    "BIIB": ("Biogen", "Biotechnology", "Health Care"),
    "MRNA": ("Moderna", "Biotechnology", "Health Care"),
    # Life Sciences Tools & Services
    "TMO": ("Thermo Fisher", "Life Sciences Tools & Services", "Health Care"),
    "DHR": ("Danaher", "Life Sciences Tools & Services", "Health Care"),
    "ABT": ("Abbott Laboratories", "Life Sciences Tools & Services", "Health Care"),
    "MDT": ("Medtronic", "Life Sciences Tools & Services", "Health Care"),
    "ISRG": ("Intuitive Surgical", "Life Sciences Tools & Services", "Health Care"),
    # Health Care Providers & Services
    "UNH": ("UnitedHealth", "Health Care Providers & Services", "Health Care"),
    "CVS": ("CVS Health", "Health Care Providers & Services", "Health Care"),
    "ELV": ("Elevance Health", "Health Care Providers & Services", "Health Care"),
    "CI": ("Cigna", "Health Care Providers & Services", "Health Care"),
    "HUM": ("Humana", "Health Care Providers & Services", "Health Care"),
    # Broadline Retail
    "AMZN": ("Amazon", "Broadline Retail", "Consumer Discretionary"),
    "COST": ("Costco", "Broadline Retail", "Consumer Discretionary"),
    "TGT": ("Target", "Broadline Retail", "Consumer Discretionary"),
    "HD": ("Home Depot", "Broadline Retail", "Consumer Discretionary"),
    "LOW": ("Lowe's", "Broadline Retail", "Consumer Discretionary"),
    # Automobiles
    "TSLA": ("Tesla", "Automobiles", "Consumer Discretionary"),
    "GM": ("General Motors", "Automobiles", "Consumer Discretionary"),
    "F": ("Ford", "Automobiles", "Consumer Discretionary"),
    "RIVN": ("Rivian", "Automobiles", "Consumer Discretionary"),
    # Hotels, Restaurants & Leisure
    "MCD": ("McDonald's", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "SBUX": ("Starbucks", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "CMG": ("Chipotle", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "YUM": ("Yum! Brands", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "MAR": ("Marriott", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "HLT": ("Hilton", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "BKNG": ("Booking Holdings", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    "UBER": ("Uber", "Hotels, Restaurants & Leisure", "Consumer Discretionary"),
    # Household Durables
    "NKE": ("Nike", "Household Durables", "Consumer Discretionary"),
    "LULU": ("Lululemon", "Household Durables", "Consumer Discretionary"),
    "LEG": ("Leggett & Platt", "Household Durables", "Consumer Discretionary"),
    "WHR": ("Whirlpool", "Household Durables", "Consumer Discretionary"),
    # Entertainment
    "DIS": ("Walt Disney", "Entertainment", "Communication Services"),
    "NFLX": ("Netflix", "Entertainment", "Communication Services"),
    "WBD": ("Warner Bros Discovery", "Entertainment", "Communication Services"),
    "PSKY": ("Paramount Skydance", "Entertainment", "Communication Services"),
    "SPOT": ("Spotify", "Entertainment", "Communication Services"),
    # Wireless Telecommunication Services
    "TMUS": ("T-Mobile US", "Wireless Telecommunication Services", "Communication Services"),
    "VZ": ("Verizon", "Wireless Telecommunication Services", "Communication Services"),
    "T": ("AT&T", "Wireless Telecommunication Services", "Communication Services"),
    # Beverages
    "KO": ("Coca-Cola", "Beverages", "Consumer Staples"),
    "PEP": ("PepsiCo", "Beverages", "Consumer Staples"),
    "MDLZ": ("Mondelez", "Beverages", "Consumer Staples"),
    "KDP": ("Keurig Dr Pepper", "Beverages", "Consumer Staples"),
    "STZ": ("Constellation Brands", "Beverages", "Consumer Staples"),
    # Food Products
    "PG": ("Procter & Gamble", "Household Products", "Consumer Staples"),
    "CL": ("Colgate-Palmolive", "Household Products", "Consumer Staples"),
    "KMB": ("Kimberly-Clark", "Household Products", "Consumer Staples"),
    "GIS": ("General Mills", "Food Products", "Consumer Staples"),
    "KHC": ("Kraft Heinz", "Food Products", "Consumer Staples"),
    "WMT": ("Walmart", "Consumer Staples Retail", "Consumer Staples"),
    # Oil, Gas & Consumable Fuels
    "XOM": ("Exxon Mobil", "Oil, Gas & Consumable Fuels", "Energy"),
    "CVX": ("Chevron", "Oil, Gas & Consumable Fuels", "Energy"),
    "COP": ("ConocoPhillips", "Oil, Gas & Consumable Fuels", "Energy"),
    "SLB": ("Schlumberger", "Oil, Gas & Consumable Fuels", "Energy"),
    "EOG": ("EOG Resources", "Oil, Gas & Consumable Fuels", "Energy"),
    "OXY": ("Occidental Petroleum", "Oil, Gas & Consumable Fuels", "Energy"),
    "PSX": ("Phillips 66", "Oil, Gas & Consumable Fuels", "Energy"),
    # Metals & Mining
    "NEM": ("Newmont", "Metals & Mining", "Materials"),
    "FCX": ("Freeport-McMoRan", "Metals & Mining", "Materials"),
    "NUE": ("Nucor", "Metals & Mining", "Materials"),
    "STLD": ("Steel Dynamics", "Metals & Mining", "Materials"),
    "CLF": ("Cleveland-Cliffs", "Metals & Mining", "Materials"),
    # Electrical Equipment
    "ETN": ("Eaton", "Electrical Equipment", "Industrials"),
    "EMR": ("Emerson Electric", "Electrical Equipment", "Industrials"),
    "HON": ("Honeywell", "Electrical Equipment", "Industrials"),
    "MMM": ("3M", "Industrial Conglomerates", "Industrials"),
    "PH": ("Parker-Hannifin", "Electrical Equipment", "Industrials"),
    # Machinery
    "CAT": ("Caterpillar", "Machinery", "Industrials"),
    "DE": ("Deere", "Machinery", "Industrials"),
    "CMI": ("Cummins", "Machinery", "Industrials"),
    "IR": ("Ingersoll Rand", "Machinery", "Industrials"),
    # Aerospace & Defense
    "BA": ("Boeing", "Aerospace & Defense", "Industrials"),
    "LMT": ("Lockheed Martin", "Aerospace & Defense", "Industrials"),
    "RTX": ("RTX", "Aerospace & Defense", "Industrials"),
    "NOC": ("Northrop Grumman", "Aerospace & Defense", "Industrials"),
    "GE": ("GE Aerospace", "Aerospace & Defense", "Industrials"),
    # Real Estate Management & Development (REITs)
    "AMT": ("American Tower", "Real Estate Management & Development", "Real Estate"),
    "PLD": ("Prologis", "Real Estate Management & Development", "Real Estate"),
    "EQIX": ("Equinix", "Real Estate Management & Development", "Real Estate"),
    "SPG": ("Simon Property Group", "Real Estate Management & Development", "Real Estate"),
    "O": ("Realty Income", "Real Estate Management & Development", "Real Estate"),
}

# ---------------------------------------------------------------------------
# China A-shares — GICS sub-industry universe
# code: (name, GICS sub-industry, GICS sector)
# ---------------------------------------------------------------------------
CN_RAW = {
    # Banks
    "601398": ("工商银行", "Banks", "Financials"),
    "601939": ("建设银行", "Banks", "Financials"),
    "601288": ("农业银行", "Banks", "Financials"),
    "601988": ("中国银行", "Banks", "Financials"),
    "600036": ("招商银行", "Banks", "Financials"),
    "601166": ("兴业银行", "Banks", "Financials"),
    "600000": ("浦发银行", "Banks", "Financials"),
    "601328": ("交通银行", "Banks", "Financials"),
    # Capital Markets
    "600030": ("中信证券", "Capital Markets", "Financials"),
    "601688": ("华泰证券", "Capital Markets", "Financials"),
    "600837": ("海通证券", "Capital Markets", "Financials"),
    "000776": ("广发证券", "Capital Markets", "Financials"),
    "601211": ("国泰君安", "Capital Markets", "Financials"),
    "600999": ("招商证券", "Capital Markets", "Financials"),
    # Insurance
    "601318": ("中国平安", "Insurance", "Financials"),
    "601628": ("中国人寿", "Insurance", "Financials"),
    "601601": ("中国太保", "Insurance", "Financials"),
    "601336": ("新华保险", "Insurance", "Financials"),
    # Beverages
    "600519": ("贵州茅台", "Beverages", "Consumer Staples"),
    "000858": ("五粮液", "Beverages", "Consumer Staples"),
    "002304": ("洋河股份", "Beverages", "Consumer Staples"),
    "000568": ("泸州老窖", "Beverages", "Consumer Staples"),
    "600809": ("山西汾酒", "Beverages", "Consumer Staples"),
    "000596": ("古井贡酒", "Beverages", "Consumer Staples"),
    # Food Products
    "603288": ("海天味业", "Food Products", "Consumer Staples"),
    "600887": ("伊利股份", "Food Products", "Consumer Staples"),
    "002714": ("牧原股份", "Food Products", "Consumer Staples"),
    "000876": ("新希望", "Food Products", "Consumer Staples"),
    "600298": ("安琪酵母", "Food Products", "Consumer Staples"),
    # Pharmaceuticals
    "600276": ("恒瑞医药", "Pharmaceuticals", "Health Care"),
    "300760": ("迈瑞医疗", "Pharmaceuticals", "Health Care"),
    "002007": ("华兰生物", "Pharmaceuticals", "Health Care"),
    "600196": ("复星医药", "Pharmaceuticals", "Health Care"),
    "300015": ("爱尔眼科", "Health Care Providers & Services", "Health Care"),
    # Biotechnology
    "300122": ("智飞生物", "Biotechnology", "Health Care"),
    "300142": ("沃森生物", "Biotechnology", "Health Care"),
    "688180": ("君实生物", "Biotechnology", "Health Care"),
    "688185": ("康希诺", "Biotechnology", "Health Care"),
    # Semiconductors & Semiconductor Equipment
    "688981": ("中芯国际", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "002371": ("北方华创", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "603501": ("韦尔股份", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "002049": ("紫光国微", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "688012": ("中微公司", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "603986": ("兆易创新", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "300661": ("圣邦股份", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "688008": ("澜起科技", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    # Software
    "600570": ("恒生电子", "Software", "Information Technology"),
    "002230": ("科大讯飞", "Software", "Information Technology"),
    "300059": ("东方财富", "Capital Markets", "Financials"),
    "688111": ("金山办公", "Software", "Information Technology"),
    "002195": ("岩山科技", "Software", "Information Technology"),
    "300033": ("同花顺", "Software", "Information Technology"),
    # Electrical Equipment
    "300750": ("宁德时代", "Electrical Equipment", "Industrials"),
    "601012": ("隆基绿能", "Electrical Equipment", "Industrials"),
    "002594": ("比亚迪", "Automobiles", "Consumer Discretionary"),
    "300274": ("阳光电源", "Electrical Equipment", "Industrials"),
    "002460": ("赣锋锂业", "Metals & Mining", "Materials"),
    "600438": ("通威股份", "Electrical Equipment", "Industrials"),
    "002129": ("TCL中环", "Semiconductors & Semiconductor Equipment", "Information Technology"),
    "300014": ("亿纬锂能", "Electrical Equipment", "Industrials"),
    "002709": ("天赐材料", "Electrical Equipment", "Industrials"),
    "688599": ("天合光能", "Electrical Equipment", "Industrials"),
    # Automobiles
    "600104": ("上汽集团", "Automobiles", "Consumer Discretionary"),
    "601633": ("长城汽车", "Automobiles", "Consumer Discretionary"),
    "000625": ("长安汽车", "Automobiles", "Consumer Discretionary"),
    "601238": ("广汽集团", "Automobiles", "Consumer Discretionary"),
    # Metals & Mining
    "601899": ("紫金矿业", "Metals & Mining", "Materials"),
    "600362": ("江西铜业", "Metals & Mining", "Materials"),
    "601600": ("中国铝业", "Metals & Mining", "Materials"),
    "000630": ("铜陵有色", "Metals & Mining", "Materials"),
    "603993": ("洛阳钼业", "Metals & Mining", "Materials"),
    # Oil, Gas & Consumable Fuels
    "601857": ("中国石油", "Oil, Gas & Consumable Fuels", "Energy"),
    "600028": ("中国石化", "Oil, Gas & Consumable Fuels", "Energy"),
    "601088": ("中国神华", "Oil, Gas & Consumable Fuels", "Energy"),
    "601225": ("陕西煤业", "Oil, Gas & Consumable Fuels", "Energy"),
    "600188": ("兖矿能源", "Oil, Gas & Consumable Fuels", "Energy"),
    # Electric Utilities
    "600900": ("长江电力", "Electric Utilities", "Utilities"),
    "601985": ("中国核电", "Electric Utilities", "Utilities"),
    "600011": ("华能国际", "Electric Utilities", "Utilities"),
    "601991": ("大唐发电", "Electric Utilities", "Utilities"),
    # Real Estate Management & Development
    "000002": ("万科A", "Real Estate Management & Development", "Real Estate"),
    "600048": ("保利发展", "Real Estate Management & Development", "Real Estate"),
    "001979": ("招商蛇口", "Real Estate Management & Development", "Real Estate"),
    "600606": ("绿地控股", "Real Estate Management & Development", "Real Estate"),
    # Construction & Engineering
    "601668": ("中国建筑", "Construction & Engineering", "Industrials"),
    "601390": ("中国中铁", "Construction & Engineering", "Industrials"),
    "601186": ("中国铁建", "Construction & Engineering", "Industrials"),
    # Machinery
    "600031": ("三一重工", "Machinery", "Industrials"),
    "000157": ("中联重科", "Machinery", "Industrials"),
    "601766": ("中国中车", "Machinery", "Industrials"),
    # Household Durables
    "000333": ("美的集团", "Household Durables", "Consumer Discretionary"),
    "000651": ("格力电器", "Household Durables", "Consumer Discretionary"),
    "600690": ("海尔智家", "Household Durables", "Consumer Discretionary"),
    "002508": ("老板电器", "Household Durables", "Consumer Discretionary"),
    # Electronic Equipment, Instruments & Components
    "002475": ("立讯精密", "Electronic Equipment, Instruments & Components", "Information Technology"),
    "002415": ("海康威视", "Electronic Equipment, Instruments & Components", "Information Technology"),
    "000725": ("京东方A", "Electronic Equipment, Instruments & Components", "Information Technology"),
    "002241": ("歌尔股份", "Electronic Equipment, Instruments & Components", "Information Technology"),
    # Telecom
    "600941": ("中国移动", "Wireless Telecommunication Services", "Communication Services"),
    "601728": ("中国电信", "Wireless Telecommunication Services", "Communication Services"),
    "600050": ("中国联通", "Wireless Telecommunication Services", "Communication Services"),
    # Broadline Retail
    "002024": ("苏宁易购", "Broadline Retail", "Consumer Discretionary"),
    "600694": ("大商股份", "Broadline Retail", "Consumer Discretionary"),
    # Textiles, Apparel & Luxury Goods
    "002029": ("七匹狼", "Textiles, Apparel & Luxury Goods", "Consumer Discretionary"),
    "600398": ("海澜之家", "Textiles, Apparel & Luxury Goods", "Consumer Discretionary"),
}

# ---------------------------------------------------------------------------
# Preset themes — 3 per market, 12 stocks each
# ---------------------------------------------------------------------------
HK_THEMES = [
    ("科技龙头", "00700 09988 01810 01347 00981 03690 09888 02015 01024 01698 02382 00268"),
    ("金融地产", "00005 00011 00023 00083 00123 00688 01109 00016 00017 00012 00388 02628"),
    ("医药消费", "01177 02171 06160 09926 01801 02020 00291 00288 00345 06862 02331 01579"),
]
US_THEMES = [
    ("AI半导体", "NVDA AVGO AMD INTC QCOM TXN MU AMAT LRCX KLAC MRVL ARM"),
    ("科技巨头", "AAPL MSFT GOOGL AMZN META TSLA NFLX ORCL CRM ADBE NOW UBER"),
    ("金融医药", "JPM BAC GS MS WFC UNH JNJ LLY PFE MRK ABBV TMO"),
]
CN_THEMES = [
    ("白酒消费", "600519 000858 002304 000568 600809 000596 603288 600887 000333 000651 002714 600690"),
    ("新能源", "300750 601012 002594 300274 002460 600438 601899 603993 002129 300014 002709 688599"),
    ("银行地产", "601398 601939 600036 601288 601166 600000 601318 601668 000002 600048 601211 600030"),
]


def cn_symbol(code):
    return ("sh" if code.startswith("6") else "sz") + code


if __name__ == "__main__":
    print("US stocks:", len(US_RAW), "industries:", len(set(v[1] for v in US_RAW.values())))
    print("CN stocks:", len(CN_RAW), "industries:", len(set(v[1] for v in CN_RAW.values())))
    for label, themes in [("HK", HK_THEMES), ("US", US_THEMES), ("CN", CN_THEMES)]:
        for name, codes in themes:
            print(f"  {label} {name}: {len(codes.split())} stocks")
