# -*- coding: utf-8 -*-
"""海外工厂城市地理编码（Nominatim，结果缓存到本地）。"""
import json, os, re, time, requests

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "overseas_geo_cache.json")
RAW = os.path.join(HERE, "overseas_factories.json")

EN = {
 "泰国":"Thailand","印尼":"Indonesia","印度":"India","越南":"Vietnam","巴基斯坦":"Pakistan",
 "墨西哥":"Mexico","西班牙":"Spain","巴西":"Brazil","委内瑞拉":"Venezuela","阿根廷":"Argentina",
 "俄罗斯":"Russia","埃及":"Egypt","伊朗":"Iran","土耳其":"Turkey","马来西亚":"Malaysia",
 "匈牙利":"Hungary","乌兹别克斯坦":"Uzbekistan","法国":"France","哈萨克斯坦":"Kazakhstan",
 "厄瓜多尔":"Ecuador","白俄罗斯":"Belarus","英国":"United Kingdom","瑞典":"Sweden",
 "比利时":"Belgium","斯里兰卡":"Sri Lanka","埃塞俄比亚":"Ethiopia","乌拉圭":"Uruguay",
 "突尼斯":"Tunisia","菲律宾":"Philippines","南非":"South Africa","沙特":"Saudi Arabia",
 "澳大利亚":"Australia","（待定）":"",
}
# 国家中心点 [lat, lon]
CENTER = {
 "泰国":[15.2,101.0],"印尼":[-2.5,118.0],"印度":[22.0,79.0],"越南":[16.0,107.8],
 "巴基斯坦":[30.0,70.0],"墨西哥":[23.6,-102.5],"西班牙":[40.2,-3.7],"巴西":[-14.2,-51.9],
 "委内瑞拉":[6.4,-66.6],"阿根廷":[-38.4,-63.6],"俄罗斯":[61.5,105.3],"埃及":[26.8,30.8],
 "伊朗":[32.4,53.7],"土耳其":[39.0,35.2],"马来西亚":[4.2,101.9],"匈牙利":[47.2,19.5],
 "乌兹别克斯坦":[41.4,64.6],"法国":[46.6,2.2],"哈萨克斯坦":[48.0,66.9],"厄瓜多尔":[-1.8,-78.5],
 "白俄罗斯":[53.7,27.9],"英国":[54.0,-2.0],"瑞典":[62.0,15.0],"比利时":[50.6,4.6],
 "斯里兰卡":[7.6,80.7],"埃塞俄比亚":[9.1,40.5],"乌拉圭":[-32.5,-55.8],"突尼斯":[33.9,9.5],
 "菲律宾":[12.9,121.8],"南非":[-29.0,24.0],"沙特":[23.9,45.1],"澳大利亚":[-25.3,133.8],
}
CITY_EN = {
 "罗勇府":"Rayong","春武里府":"Chonburi","雅加达":"Jakarta","古吉拉特邦 Halol":"Halol Gujarat",
 "古吉拉特邦":"Gujarat","兴安省":"Hung Yen","卡拉奇":"Karachi","加利西亚":"Galicia",
 "圣保罗州雅卡雷伊":"Jacarei Sao Paulo","（卡玛斯园区）":" Naberezhnye Chelny","巴塞罗那":"Barcelona",
 "罗勇府 WHA 工业园":"Rayong WHA Industrial Estate","巴伊亚州卡马萨里":"Camaçari Bahia",
 "塞格德":"Szeged","吉扎克州":"Jizzakh","汉巴赫":"Hambach","科马罗姆":"Komarom",
 "莎阿南":"Shah Alam","丹戎马林":"Tanjung Malim","明斯克州":"Minsk","考文垂":"Coventry",
 "海瑟尔":"Hethel","哥德堡":"Gothenburg","根特":"Ghent","瓦伦西亚":"Valencia",
 "伊达尔戈州":"Hidalgo","阿斯塔纳":"Astana","萨达特城":"Sadat City","顺化":"Hue",
 "森美兰州":"Negeri Sembilan","拉合尔":"Lahore","利佩茨克州":"Lipetsk","开罗":"Cairo",
 "十月六城":"6th of October City","库哈工业区":"Kuha Industrial",
}
UA = {"User-Agent":"auto-research/1.0 (contact: research@example.com)"}

def geocode(q):
    try:
        r = requests.get("https://nominatim.openstreetmap.org/search",
                         params={"q":q,"format":"json","limit":1}, headers=UA, timeout=20)
        if r.ok and r.json():
            x=r.json()[0]
            return [round(float(x["lat"]),4), round(float(x["lon"]),4)]
    except Exception as e:
        print("  !", q, e)
    return None

def main():
    d=json.load(open(RAW,encoding="utf-8"))
    cache=json.load(open(CACHE,encoding="utf-8")) if os.path.exists(CACHE) else {}
    for r in d["factories"]:
        country, city = r["country"], r["city"]
        key = country+"|"+city
        if key in cache: continue
        if city.startswith("（") or not city:
            cache[key]=CENTER.get(country,[39.9,116.4]); continue
        ce=CITY_EN.get(city,city)
        en=EN.get(country,country)
        q=f"{ce}, {en}" if ce else en
        v=geocode(q)
        if not v: v=CENTER.get(country,[39.9,116.4])
        cache[key]=v
        print(key, v)
        json.dump(cache,open(CACHE,"w",encoding="utf-8"),ensure_ascii=False,indent=0)
        time.sleep(1.1)
    json.dump(cache,open(CACHE,"w",encoding="utf-8"),ensure_ascii=False,indent=0)
    print("geocoded",len(cache))

if __name__=="__main__":
    main()
