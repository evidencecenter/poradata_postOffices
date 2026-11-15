#!/usr/bin/env python3
"""
Сборка данных для спецпроекта «Открытка с Севера».

Вход:  data/source/post_offices_azrf.geojson — выгрузка справочника отделений (791 запись, 9 регионов)
Выход: data/processed/offices.json  — обработанные записи (для build_geo.mjs и для сайта)
       data/processed/offices.csv   — то же в табличном виде, для проверки
       data/processed/stats.json    — сводные цифры, которые цитируются в тексте

Что делает:
 1. Определяет населённый пункт отделения (без номера и служебных пометок).
 2. Относит каждое отделение к муниципальному району / округу по диапазонам индексов
    (первые цифры индекса совпадают с почтовым делением районов) и проверяет это
    расстоянием до административного центра.
 3. Определяет ступень: столица региона / центр района (округа) / прочий населённый пункт.
 4. Считает нормативный срок пересылки письма из Москвы по приказу Минцифры России
    от 29.04.2022 № 400 в редакции приказа от 18.11.2025 № 1037 (действует с 01.03.2026):
      Москва → столица региона ............ по таблице приложения № 1
      столица → центр района/округа ....... 2 календарных дня
      центр района/округа → поселение ..... 3 календарных дня
      сроки складываются (п. 6), день приёма не считается;
      для труднодоступных пунктов оператор может увеличить срок не более чем на 21 день (п. 7).
 5. Считает расстояния по дуге большого круга (сфера R = 6371 км), не по дорогам.

Запуск: python3 scripts/build_data.py
"""
import csv
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "source" / "post_offices_azrf.geojson"
OUT = ROOT / "data" / "processed"
OUT.mkdir(parents=True, exist_ok=True)

R_EARTH = 6371.0088
MOSCOW = (55.7558, 37.6173)


def gc_km(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R_EARTH * math.asin(math.sqrt(a))


# ---------------------------------------------------------------------------
# 1. Столицы регионов и контрольные сроки Москва → столица
#    Приказ Минцифры № 400 (ред. № 1037), приложение № 1, календарные дни.
# ---------------------------------------------------------------------------
CAPITALS = {
    "Архангельская область":             {"city": "Архангельск",  "lat": 64.5399, "lon": 40.5158, "days": 5, "in_data": True},
    "Мурманская область":                {"city": "Мурманск",     "lat": 68.9707, "lon": 33.0749, "days": 5, "in_data": True},
    "Ненецкий автономный округ":         {"city": "Нарьян-Мар",   "lat": 67.6381, "lon": 53.0069, "days": 5, "in_data": True},
    "Республика Коми":                   {"city": "Сыктывкар",    "lat": 61.6688, "lon": 50.8364, "days": 6, "in_data": False},
    "Республика Карелия":                {"city": "Петрозаводск", "lat": 61.7849, "lon": 34.3469, "days": 6, "in_data": False},
    "Ямало-Ненецкий автономный округ":   {"city": "Салехард",     "lat": 66.5300, "lon": 66.6019, "days": 4, "in_data": True},
    "Красноярский край":                 {"city": "Красноярск",   "lat": 56.0106, "lon": 92.8526, "days": 4, "in_data": False},
    "Республика Саха (Якутия)":          {"city": "Якутск",       "lat": 62.0281, "lon": 129.7326, "days": 5, "in_data": False},
    "Чукотский автономный округ":        {"city": "Анадырь",      "lat": 64.7337, "lon": 177.5089, "days": 6, "in_data": True},
}
STAGE_CAPITAL_TO_CENTER = 2
STAGE_CENTER_TO_SETTLEMENT = 3
HARD_TO_REACH_EXTRA = 21

SHORT_REGION = {
    "Архангельская область": "Архангельская обл.",
    "Мурманская область": "Мурманская обл.",
    "Ненецкий автономный округ": "НАО",
    "Республика Коми": "Коми",
    "Республика Карелия": "Карелия",
    "Ямало-Ненецкий автономный округ": "ЯНАО",
    "Красноярский край": "Красноярский край",
    "Республика Саха (Якутия)": "Якутия",
    "Чукотский автономный округ": "Чукотка",
}

# ---------------------------------------------------------------------------
# 2. Районы / округа по диапазонам индексов.
#    (начало, конец, название МО, населённый пункт — административный центр)
#    Центр = "@capital" означает, что центр района — столица региона
#    (Приморский округ → Архангельск, Анадырский район → Анадырь).
# ---------------------------------------------------------------------------
DISTRICTS = [
    # Архангельская область (часть, входящая в АЗРФ)
    (163000, 163088, "ГО Архангельск", "Архангельск"),
    (163961, 163961, "ГО Архангельск", "Архангельск"),
    (163055, 163055, "ГО Новая Земля", "Белушья Губа"),
    (163100, 163100, "ГО Новая Земля", "Белушья Губа"),
    (163110, 163110, "Приморский округ", "@capital"),
    (163500, 163599, "Приморский округ", "@capital"),
    (164070, 164070, "Приморский округ", "@capital"),
    (164500, 164531, "ГО Северодвинск", "Северодвинск"),
    (164600, 164657, "Пинежский округ", "Карпогоры"),
    (164670, 164699, "Лешуконский округ", "Лешуконское"),
    (164750, 164773, "Мезенский округ", "Мезень"),
    (164820, 164899, "Онежский округ", "Онега"),
    (164900, 164903, "ГО Новодвинск", "Новодвинск"),
    # Ненецкий АО
    (166000, 166004, "ГО Нарьян-Мар", "Нарьян-Мар"),
    (166700, 166750, "Заполярный район", "Искателей"),
    # Республика Коми (часть, входящая в АЗРФ)
    (169480, 169497, "Усть-Цилемский район", "Усть-Цильма"),
    (169710, 169731, "ГО Усинск", "Усинск"),
    (169810, 169849, "ГО Инта", "Инта"),
    (169900, 169945, "ГО Воркута", "Воркута"),
    # Мурманская область
    (183001, 183074, "ГО Мурманск", "Мурманск"),
    (183961, 183961, "ГО Мурманск", "Мурманск"),
    (184635, 184635, "ГО Мурманск", "Мурманск"),
    (184001, 184070, "Кандалакшский район", "Кандалакша"),
    (184120, 184144, "Ковдорский округ", "Ковдор"),
    (184204, 184211, "ГО Апатиты", "Апатиты"),
    (184220, 184220, "ГО Полярные Зори", "Полярные Зори"),
    (184230, 184230, "ГО Полярные Зори", "Полярные Зори"),
    (184227, 184227, "ГО Кировск", "Кировск"),
    (184245, 184256, "ГО Кировск", "Кировск"),
    (184310, 184310, "ЗАТО Заозёрск", "Заозерск"),
    (184321, 184381, "Кольский район", "Кола"),
    (184372, 184372, "ЗАТО Видяево", "Видяево"),
    (184630, 184630, "Кольский район", "Кола"),
    (184664, 184664, "Кольский район", "Кола"),
    (184402, 184433, "Печенгский округ", "Никель"),
    (184505, 184512, "ГО Мончегорск", "Мончегорск"),
    (184530, 184538, "ГО Оленегорск", "Оленегорск"),
    (184570, 184595, "Ловозерский район", "Ловозеро"),
    (184601, 184606, "ЗАТО Североморск", "Североморск"),
    (184620, 184621, "ЗАТО Североморск", "Североморск"),
    (184637, 184637, "ЗАТО Североморск", "Североморск"),
    (184640, 184640, "ЗАТО Островной", "Островной"),
    (184650, 184653, "ЗАТО Александровск", "Полярный"),
    (184670, 184682, "ЗАТО Александровск", "Полярный"),
    (184701, 184716, "Терский район", "Умба"),
    # Республика Карелия (часть, входящая в АЗРФ)
    (186410, 186460, "Сегежский район", "Сегежа"),
    (186500, 186590, "Беломорский район", "Беломорск"),
    (186601, 186622, "Кемский район", "Кемь"),
    (186655, 186675, "Лоухский район", "Лоухи"),
    (186900, 186918, "Калевальский район", "Калевала"),
    (186930, 186942, "Костомукшский ГО", "Костомукша"),
    # Ямало-Ненецкий АО
    (629001, 629008, "ГО Салехард", "Салехард"),
    (629300, 629325, "ГО Новый Уренгой", "Новый Уренгой"),
    (629350, 629372, "Тазовский район", "Тазовский"),
    (629380, 629384, "Красноселькупский район", "Красноселькуп"),
    (629400, 629405, "ГО Лабытнанги", "Лабытнанги"),
    (629420, 629420, "Приуральский район", "Аксарка"),
    (629601, 629604, "ГО Муравленко", "Муравленко"),
    (629620, 629636, "Приуральский район", "Аксарка"),
    (629640, 629652, "Шурышкарский район", "Мужи"),
    (629700, 629721, "Ямальский район", "Яр-Сале"),
    (629733, 629761, "Надымский район", "Надым"),
    (629801, 629828, "ГО Ноябрьск", "Ноябрьск"),
    (629830, 629841, "ГО Губкинский", "Губкинский"),
    (629850, 629880, "Пуровский район", "Тарко-Сале"),
    # Красноярский край (часть, входящая в АЗРФ)
    (647000, 647506, "Таймырский Долгано-Ненецкий район", "Дудинка"),
    (648000, 648594, "Эвенкийский район", "Тура"),
    (663200, 663253, "Туруханский район", "Туруханск"),
    (663302, 663341, "ГО Норильск", "Норильск"),
    # Республика Саха (Якутия), 13 арктических улусов
    (678330, 678343, "Жиганский улус", "Жиганск"),
    (678400, 678421, "Булунский улус", "Тикси"),
    (678431, 678440, "Анабарский улус", "Саскылах"),
    (678480, 678492, "Оленёкский улус", "Оленек"),
    (678500, 678530, "Верхоянский улус", "Батагай"),
    (678540, 678571, "Усть-Янский улус", "Депутатский"),
    (678580, 678586, "Эвено-Бытантайский улус", "Батагай-Алыта"),
    (678761, 678773, "Верхнеколымский улус", "Зырянка"),
    (678781, 678797, "Среднеколымский улус", "Среднеколымск"),
    (678800, 678815, "Аллаиховский улус", "Чокурдах"),
    (678822, 678837, "Нижнеколымский улус", "Черский"),
    (678860, 678871, "Момский улус", "Хонуу"),
    (678881, 678881, "Абыйский улус", "Белая Гора"),   # по положению: 55 км до Белой Горы, 180 км до Хонуу
    (678890, 678895, "Абыйский улус", "Белая Гора"),
    # Чукотский АО
    (689000, 689000, "ГО Анадырь", "Анадырь"),
    (689500, 689541, "Анадырский район", "@capital"),
    (689100, 689125, "Беринговский район", "Беринговский"),
    (689201, 689235, "Иультинский район", "Эгвекинот"),
    (689360, 689380, "Иультинский район", "Эгвекинот"),
    (689251, 689275, "Провиденский округ", "Провидения"),
    (689300, 689330, "Чукотский район", "Лаврентия"),
    (689400, 689425, "Чаунский район", "Певек"),
    (689450, 689480, "Билибинский район", "Билибино"),
]

# Отдельные правки координат (с источником) и записи без надёжных координат
COORD_FIX = {
    163110: {"lat": 80.333, "lon": 52.800,
             "note": "В выгрузке точка в ~70 км от бухты; поставлена в бухту Тихую (о. Гукера), где отделение открыто в 2014 году."},
}
NO_GEO = {
    163100: "Координата в выгрузке указывает в Республику Коми (62° с. ш.), а название — на мыс Желания (Новая Земля). "
            "Национальный парк «Русская Арктика» называет отделение «Архангельск 163100» на острове Хейса (Земля Франца-Иосифа). "
            "Источники расходятся, поэтому точку на карту не ставим.",
}
SORTING_CENTERS = {163961, 183961}  # МСЦ — магистральные сортировочные центры, не отделения для клиентов

# Сезонные отделения национального парка «Русская Арктика»
SEASONAL = {163100, 163110}


def settlement_of(name: str, index: int) -> str:
    """Название населённого пункта из названия отделения."""
    if index == 163055:
        return "Белушья Губа"          # «Архангельск 55» — почтовый адрес пос. Белушья Губа (Новая Земля)
    n = name.strip()
    n = re.sub(r"\s*-\s*О\.\s.*$", "", n)          # «Бухта Тихая - О. Гукера …»
    n = re.sub(r"\s+Мсц-\d+$", "", n, flags=re.I)
    n = re.sub(r"\s+Ппс$", "", n, flags=re.I)
    n = re.sub(r"\s+\d+(\s+Ппс)?$", "", n, flags=re.I)
    n = re.sub(r"\s+\d+$", "", n)
    n = re.sub(r"^Поселок\s+", "", n)
    n = n.replace("Мыс-Каменный", "Мыс Каменный")
    return re.sub(r"\s{2,}", " ", n).strip()


def district_of(index: int):
    # более узкие диапазоны имеют приоритет
    best = None
    for a, b, name, center in DISTRICTS:
        if a <= index <= b:
            if best is None or (b - a) < (best[1] - best[0]):
                best = (a, b, name, center)
    return best


def main():
    gj = json.loads(SRC.read_text(encoding="utf-8"))
    feats = gj["features"]
    assert len(feats) == 791, len(feats)

    rows = []
    for f in feats:
        p = f["properties"]
        idx = int(p["index"])
        lon, lat = f["geometry"]["coordinates"]
        geo_note = ""
        geo_ok = True
        if idx in COORD_FIX:
            lat, lon = COORD_FIX[idx]["lat"], COORD_FIX[idx]["lon"]
            geo_note = COORD_FIX[idx]["note"]
        if idx in NO_GEO:
            geo_ok = False
            geo_note = NO_GEO[idx]
        d = district_of(idx)
        if d is None:
            raise SystemExit(f"Нет района для {idx} {p['name']}")
        region = p["region"]
        cap = CAPITALS[region]
        settlement = settlement_of(p["name"], idx)
        center = cap["city"] if d[3] == "@capital" else d[3]
        if idx in SORTING_CENTERS:
            level = "sorting"
        elif settlement == cap["city"]:
            level = "capital"
        elif settlement == center:
            level = "center"
        else:
            level = "settlement"
        rows.append({
            "index": idx, "name": p["name"].replace("  ", " "), "settlement": settlement,
            "region": region, "region_short": SHORT_REGION[region],
            "district": d[2], "center": center, "center_is_capital": d[3] == "@capital" or center == cap["city"],
            "capital": cap["city"], "level": level,
            "lat": round(lat, 5), "lon": round(lon, 5), "geo_ok": geo_ok, "geo_note": geo_note,
            "seasonal": idx in SEASONAL,
        })

    # одинаковые координаты у разных населённых пунктов: геокодер поставил посёлок в точку соседа.
    # Точку сохраняем за центром района (если он там), остальным ставим пометку «приблизительно»
    # и не учитываем их в расчётах расстояний.
    by_pt = defaultdict(set)
    for r in rows:
        if r["geo_ok"] and r["level"] != "sorting":
            by_pt[(r["lat"], r["lon"])].add(r["settlement"])
    for r in rows:
        r["geo_approx"] = False
        names = by_pt.get((r["lat"], r["lon"]), set())
        if len(names) > 1:
            owners = {rr["settlement"] for rr in rows if (rr["lat"], rr["lon"]) == (r["lat"], r["lon"]) and rr["level"] in ("capital", "center")}
            if r["settlement"] not in owners:
                r["geo_approx"] = True
                r["geo_note"] = (r["geo_note"] + " " if r["geo_note"] else "") + "Координата совпадает с соседним населённым пунктом (" + ", ".join(sorted(names - {r["settlement"]})) + "); в расчётах расстояний не учитывается."

    # координаты центров районов: берём по отделению этого населённого пункта
    settle_coord = {}
    for r in rows:
        if r["geo_ok"]:
            settle_coord.setdefault((r["region"], r["settlement"]), (r["lat"], r["lon"]))
    for reg, c in CAPITALS.items():
        settle_coord.setdefault((reg, c["city"]), (c["lat"], c["lon"]))

    for r in rows:
        cap = CAPITALS[r["region"]]
        T = cap["days"]
        if r["level"] == "capital":
            days = T
        elif r["level"] == "center":
            days = T + STAGE_CAPITAL_TO_CENTER
        elif r["level"] == "settlement":
            days = T + STAGE_CENTER_TO_SETTLEMENT + (0 if r["center_is_capital"] else STAGE_CAPITAL_TO_CENTER)
        else:
            days = None
        r["norm_days"] = days
        r["norm_days_max"] = days + HARD_TO_REACH_EXTRA if days is not None else None
        r["dist_moscow_km"] = round(gc_km(MOSCOW[0], MOSCOW[1], r["lat"], r["lon"])) if r["geo_ok"] else None
        cc = settle_coord.get((r["region"], r["center"]))
        if r["level"] == "settlement" and r["geo_ok"] and not r["geo_approx"] and cc:
            r["dist_center_km"] = round(gc_km(r["lat"], r["lon"], cc[0], cc[1]))
        else:
            r["dist_center_km"] = None
        r["center_lat"], r["center_lon"] = (cc if cc else (None, None))

    # ближайшее соседнее отделение в другом населённом пункте (по уникальным точкам)
    pts = {}
    for r in rows:
        if r["geo_ok"] and not r["geo_approx"] and r["level"] != "sorting":
            pts.setdefault((r["lat"], r["lon"]), []).append(r)
    keys = list(pts.keys())
    nn = {}
    for k in keys:
        best = (1e9, None)
        for k2 in keys:
            if k2 == k:
                continue
            dkm = gc_km(k[0], k[1], k2[0], k2[1])
            if dkm < best[0]:
                best = (dkm, k2)
        nn[k] = best
    for r in rows:
        k = (r["lat"], r["lon"])
        if k in nn:
            r["nn_km"] = round(nn[k][0], 1)
            r["nn_name"] = pts[nn[k][1]][0]["settlement"]
        else:
            r["nn_km"], r["nn_name"] = None, None

    # ---- QA: подозрительно далеко от центра своего района
    qa = []
    for r in rows:
        if r["dist_center_km"] and r["dist_center_km"] > 400:
            qa.append((r["index"], r["name"], r["district"], r["dist_center_km"]))

    # ---- Сводка
    valid = [r for r in rows if r["level"] != "sorting"]
    by_region = defaultdict(list)
    for r in valid:
        by_region[r["region"]].append(r)

    def med(xs):
        xs = [x for x in xs if x is not None]
        return round(statistics.median(xs)) if xs else None

    region_stats = []
    for reg, L in by_region.items():
        uniq = {(r["lat"], r["lon"]): r for r in L if r["geo_ok"] and not r["geo_approx"]}
        region_stats.append({
            "region": reg, "short": SHORT_REGION[reg], "capital": CAPITALS[reg]["city"],
            "capital_days": CAPITALS[reg]["days"],
            "capital_dist_km": round(gc_km(MOSCOW[0], MOSCOW[1], CAPITALS[reg]["lat"], CAPITALS[reg]["lon"])),
            "offices": len(L), "places": len({r["settlement"] for r in L}),
            "median_nn_km": med([nn[k][0] for k in uniq]),
            "median_last_mile_km": med([r["dist_center_km"] for r in L if r["level"] == "settlement"]),
            "max_last_mile_km": max([r["dist_center_km"] or 0 for r in L]),
            "days_range": [min(r["norm_days"] for r in L), max(r["norm_days"] for r in L)],
        })
    region_stats.sort(key=lambda s: s["capital_dist_km"])

    lvl = Counter(r["level"] for r in rows)
    days_hist = Counter(r["norm_days"] for r in valid)
    far = sorted([r for r in valid if r["dist_center_km"]], key=lambda r: -r["dist_center_km"])[:12]
    loneliest = sorted({(r["lat"], r["lon"]): r for r in valid if r["nn_km"]}.values(), key=lambda r: -r["nn_km"])[:12]

    stats = {
        "records": len(rows),
        "offices_excl_sorting": len(valid),
        "unique_points": len(keys),
        "approx_records": sum(1 for r in rows if r["geo_approx"]),
        "approx_settlements": len({(r["region"], r["settlement"]) for r in rows if r["geo_approx"]}),
        "settlements": len({(r["region"], r["settlement"]) for r in valid}),
        "levels": dict(lvl),
        "days_hist": {str(k): v for k, v in sorted(days_hist.items())},
        "regions": region_stats,
        "farthest_from_center": [{k: r[k] for k in ("index", "name", "region_short", "district", "center", "dist_center_km", "norm_days")} for r in far],
        "loneliest": [{k: r[k] for k in ("index", "settlement", "region_short", "nn_km", "nn_name")} for r in loneliest],
        "northernmost": sorted([{k: r[k] for k in ("index", "name", "lat")} for r in valid if r["geo_ok"]], key=lambda x: -x["lat"])[:5],
        "qa_far_from_center": qa,
        "norms_source": "Приказ Минцифры России от 29.04.2022 № 400 в ред. приказа от 18.11.2025 № 1037 (действует с 01.03.2026)",
    }

    (OUT / "offices.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    (OUT / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    cols = ["index", "name", "settlement", "region", "district", "center", "level", "lat", "lon", "geo_ok", "geo_approx",
            "norm_days", "norm_days_max", "dist_moscow_km", "dist_center_km", "nn_km", "nn_name", "seasonal", "geo_note"]
    with open(OUT / "offices.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print(json.dumps({k: stats[k] for k in ("records", "offices_excl_sorting", "unique_points", "approx_records", "approx_settlements", "settlements", "levels", "days_hist")}, ensure_ascii=False))
    for s in region_stats:
        print(s)
    print("FAR:", [(r["name"], r["district"], r["dist_center_km"]) for r in far])
    print("LONELY:", [(r["settlement"], r["nn_km"], r["nn_name"]) for r in loneliest])
    print("QA>400km:", qa)


if __name__ == "__main__":
    main()
