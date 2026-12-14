"""Run from repo root with Python, Playwright Chromium and openpyxl. No live site."""
import csv
import html
import io
import json
import sys
import tempfile
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ext = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else root
headers = ["", "关键词", "参考图片", "类目", "潜在商品来源", "搜索次数", "在售商品", "操作"]
rows = [["# sample", "类别", "热门视频", "10k+", "119"],
        ["# other", "类别", "热搜商品", "10k+", "1,010"],
        ["# sample", "类别", "未满足需求", "10k+", "0"]]
if len(sys.argv) > 1:
    sample = json.loads(Path(sys.argv[1]).read_text("utf-8-sig"))
    headers = sample["structures"]["tables"][0]["headers"]
    nodes = [n["text"] for n in sample["text_nodes"]["items"]]
    rows = [["# " + nodes[i+1], *nodes[i+2:i+6]] for i, t in enumerate(nodes)
            if t == "#" and nodes[i+6:i+7] == ["查看详情"]]
    assert len(rows) == 13
rows += [["# test" + str(i), "类别", "热门视频", s, "0"]
         for i, s in enumerate(["9.9K+", "—", "8k", "12 ~ 18", "1,234"])]


def render(records):
    out = ""
    for keyword, category, source, searches, selling in records:
        fields = ["", keyword, "", category, source, searches, selling, "查看详情"]
        cells = "".join('<div class="core-table-td">' + html.escape(s) + '</div>' for s in fields)
        out += '<div class="core-table-tr">' + cells + '</div>'
    return out


markup = """<meta charset=utf-8><style>.core-table-body{height:300px;overflow:auto}
.core-table-tr{display:flex;height:65px}.core-table-td{min-width:50px}</style>
<button role="tab" aria-selected="true">热门关键词</button>
<div class="core-table-container"><table><thead><tr>""" + "".join(
    "<th>" + html.escape(h) + "</th>" for h in headers) + """</tr></thead></table>
<div class="core-table-body">""" + render(rows) + """</div></div><button aria-current="page">1</button>"""
url = "https://seller.eu.tiktokshopglobalselling.com/product/opportunity"
payload = {"data": {"product_list": [{"keyword": rows[0][0], "search_count": 10000,
    "selling_products": 0, "product_id": "1234567890123456789", "title": "PRIVATE",
    "access_token": "PRIVATE", "cookie": "PRIVATE", "authorization": "PRIVATE",
    "image_url": "https://example.invalid/PRIVATE", "token": {"search_count": 666666}}],
    "has_more": True, "total": 375}}


def route(r):
    if r.request.url.startswith("chrome-extension://"):
        r.continue_()
    elif r.request.url == url:
        r.fulfill(body=markup, content_type="text/html; charset=utf-8")
    elif r.request.url.startswith(url + "/list"):
        r.fulfill(json=payload)
    else:
        r.abort()


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(tmp, channel="chromium", headless=True,
        args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"])
    ctx.route("**/*", route)
    page = ctx.pages[0]
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.evaluate("sessionStorage.setItem('crawlHub.reconnect.pending','1')")
    page.reload()
    page.wait_for_selector("#diagStart")
    print("PASS MV3 reconnect and panel")
    page.evaluate("window.beforeHooks=[fetch,XMLHttpRequest.prototype.send]")
    page.click("#diagStart")
    page.evaluate("""async () => {
      const path = location.pathname+'/list?token=PRIVATE';
      const r=await fetch(path); if(!(await r.json()).data) throw Error('body consumed');
      await new Promise(resolve=>{const x=new XMLHttpRequest();x.open('GET',path);
        x.onloadend=resolve;x.send()});
    }""")
    collect = "()=>window.__crawlHub.collectCurrentPage().then(x=>x.result)"
    result = page.evaluate(collect)
    assert result["item_count"] == len(rows), result["item_count"]
    for row, record in zip(rows, result["records"]):
        assert row == [record[k] for k in ("关键词", "类目", "潜在商品来源", "search_count_raw", "selling_products_raw")]
    assert result["records"][1]["在售商品"] == 1010
    assert [r["search_count_kind"] for r in result["records"][-5:]] == [
        "lower_bound", "missing", "rounded", "unknown", "exact"]
    assert result["records"][-5]["search_count_min"] == 9900
    assert result["records"][-1]["搜索次数"] == 1234
    assert all(r["搜索次数"] is None for r in result["records"][:-1])
    page.eval_on_selector(".core-table-body", "(e,s)=>e.innerHTML=s", render(rows[-4:]+[rows[0], ["# new", "类别", "热门视频", "1", "0"]]))
    merged = page.evaluate(collect)
    assert merged["item_count"] == len(rows)+1
    assert page.evaluate(collect)["item_count"] == len(rows)+1
    print("PASS rows, numeric semantics, overlap and same page number", len(rows)+1)
    scan = page.evaluate("""async () => {
      const el = document.querySelector(".core-table-body");
      const offsets = [];
      const result = await __crawlHub.scanProductOpportunityScroll({
        container: el, collect: () => {offsets.push(el.scrollTop);return {total_count: 6}}
      });
      return [result.completed, offsets, el.scrollHeight-el.clientHeight];
    }""")
    assert scan[0] and scan[1][0] == 0 and scan[1][-1] == scan[2] > 0
    with page.expect_download() as download:
        page.click("#diagExport")
    raw = download.value.path().read_text("utf8")
    diag = json.loads(raw)
    assert all(s not in raw for s in ("PRIVATE", "666666", "1234567890123456789", "access_token", "cookie", rows[0][0]))
    assert {r["via"] for r in diag["responses"]} == {"fetch", "xhr"}, diag["counters"]
    assert diag["frames"][0]["tables"][1]["columns"] == headers
    assert diag["frames"][-1]["collected"] == len(rows)+1
    assert diag["events"][-1]["phase"] == "completed"
    assert page.evaluate("fetch===beforeHooks[0] && XMLHttpRequest.prototype.send===beforeHooks[1]")
    print("PASS diagnostic file, fetch/XHR, redaction, cleanup", diag["counters"])
    # Real Chromium origin-private filesystem. Freeze the clock to force collisions.
    batches = page.evaluate("""async () => {
      const root = window.__crawlHubExportRootDirectory = await navigator.storage.getDirectory();
      const old = await root.getDirectoryHandle("商品机会",{create:true});
      const legacy = await old.getDirectoryHandle("热门关键词",{create:true});
      const sentinel = await legacy.getFileHandle("metadata.json",{create:true});
      const w = await sentinel.createWritable(); await w.write("unchanged"); await w.close();
      const Native = Date;
      window.Date = class extends Native {constructor(...args){super(...(args.length?args:[2026,0,2,3,4,5]))}};
      const preview = window.__crawlHubCollectionPreview;
      preview.metadata.url = location.href + '?category_infos=[{"cate_id":123,"level":2}]&token=PRIVATE';
      const save = __crawlHub.exportCollectionProject;
      try {
        const list = await Promise.all([save("女装/内衣"),save("女装/内衣")]);
        if(localStorage.getItem("crawlHub.exportLabel..2-123")!=="女装内衣") throw Error("label");
        preview.metadata.url = location.href + '?category_infos=[{"cate_id":456,"level":2}]';
        list.push(await save(),await save("运动与户外"));
        window.__crawlHubCollectionPreview = {source_type:"table",records:[{"排名":1,"商品名称":"Demo"}],
          metadata:{category_short:"箱包",rank_type:"总榜",url:location.href}};
        list.push(await save(),await save());
        const entries = [];
        for(const item of list) {
          let dir = root;
          for(const name of item.folder_name.split('/')) dir = await dir.getDirectoryHandle(name);
          const files = [];
          for await (const [name,h] of dir.entries()) {
            const f = await h.getFile();
            if (!f.size) throw Error("empty output");
            files.push(name);
            if (name==="metadata.json"){
              const metadata = await f.text();
              if (metadata.includes("PRIVATE") || JSON.parse(metadata).row_count!==item.product_count)
                throw Error("metadata");
            }
          }
          if(files.length!==4 || !files.includes(item.file_name)) throw Error("missing files");
          entries.push(item.folder_name);
        }
        if(await (await sentinel.getFile()).text()!=="unchanged") throw Error("overwrite");
        return entries;
      } finally {window.Date=Native;window.__crawlHubCollectionPreview=preview}
    }""")
    assert len(set(batches)) == 6
    assert "商品机会/女装内衣_热门关键词_2026-01-02_03-04-05_2" in batches
    assert "榜单/箱包_总榜_2026-01-02_03-04-05_2" in batches
    assert "运动与户外" in batches[3] and "运动与户外" not in batches[2]
    print("PASS Chromium filesystem, 6 distinct batches, 24 files, legacy untouched")
    page.click("#collectionMode")
    assert page.input_value("#exportCategory") == "运动与户外"
    page.fill("#exportCategory", "测试批次")
    page.click("#exportProject")
    page.locator("#message").filter(has_text="测试批次_热门关键词").wait_for()
    print("PASS category recall and export via panel")
    # Access private serializers only in the isolated offline test.
    source = (ext/"analyzer.js").read_text("utf8")
    page.evaluate(source.replace("restoreCollectionSession();\ntry {",
        "window.offlineFields=productOpportunityExportFields;window.saveDetail=saveTikTokShopProductDetail;\ntry {"))
    assert page.evaluate("""async () => {
        const obj={product_id:'123456',gallery:[],description:{images:[]}};
        const a=await saveDetail(obj),b=await saveDetail(obj);
        return a.folder!==b.folder;
    }""")
    print("PASS repeated detail JSON saves in separate directories (no images)")
    files = page.evaluate("""result=>{
        const api=window.__crawlHub, rows=api.collectionProjectData(result).products;
        return [rows,api.collectionCsv(rows,offlineFields),Array.from(api.collectionXlsx(rows,offlineFields))];
    }""", merged)
    data, csv_text, xlsx = files
    book = load_workbook(io.BytesIO(bytes(xlsx)), read_only=True)
    values = list(book.active.values)
    bykey = [dict(zip(values[0], row)) for row in values[1:]]
    assert len(bykey) == len(data) == len(list(csv.reader(io.StringIO(csv_text))))-1
    assert sum(r["keyword_category_variants"] == 2 for r in bykey) == 2
    assert sum("multiple_variants" in r["quality_flags"] for r in bykey) == 2
    for row, expected in zip(bykey, data):
        for k, v in row.items():
            assert v == (expected[k] if expected[k] is not None else ""), k
    assert bykey[1]["selling_products_raw"] == "1,010"
    print("PASS JSON/CSV/XLSX, variants and workbook cell comparison", len(bykey), len(values[0]))
    page.click("#diagStart")
    page.click("#close")
    assert page.evaluate("fetch===beforeHooks[0] && XMLHttpRequest.prototype.send===beforeHooks[1]")
    page.eval_on_selector(".core-table-tr", "(el)=>el.firstElementChild.remove()")
    assert page.evaluate("""()=>{try {__crawlHub.collectProductOpportunityData();return false}
        catch(e){return e.message.includes('列数')}}""")
    page.eval_on_selector("th:nth-child(2)", "(el)=>el.textContent='商品'")
    assert not page.evaluate("!!__crawlHub.detectProductOpportunityTable()")
    print("PASS misaligned row and non-keyword table rejection")
    if len(sys.argv) > 3:
        page.set_content(markup.replace(render(rows),render(rows[:-5])))
        page.evaluate((Path(sys.argv[3])/"analyzer.js").read_text("utf8"))
        old = page.evaluate("__crawlHub.collectProductOpportunityData().records")
        assert len(old) == len(rows)-6 and old[0]["搜索次数"] == 10000
        print("PASS reproduced old loss", len(old), "of", len(rows)-5, "and 10k+ became 10000")
        page.evaluate(source)
        assert page.evaluate("__crawlHub.collectProductOpportunityData().item_count") == len(rows)-5
    if len(sys.argv) > 4:
        for f in Path(sys.argv[4]).rglob("*.json"):
            tab = json.loads(f.read_text("utf-8-sig"))["structures"]["tables"][0]
            head, *items = tab["sample_rows"]
            def tr(row, tag):
                return "<tr>"+"".join(f"<{tag}>{html.escape(str(v))}</{tag}>" for v in row)+"</tr>"
            page.set_content("<table><thead>"+tr(head,"th")+"</thead><tbody>"+
                             "".join(tr(r,"td") for r in items)+"</tbody></table>")
            recs = page.evaluate("__crawlHub.collectPageData().records")
            assert len(recs) == len(items)
            for key in ("GMV", "点击次数", "点击率"):
                assert all(str(r[key]) == str(v[head.index(key)]) for r,v in zip(recs,items)), key
            print("PASS", f.stem, len(recs), "GMV, clicks, CTR")
    page.evaluate("__crawlHub.clearCollectionData()")
    page.reload()
    page.evaluate(source)
    def rank_page(start, titles):
        body = "".join(f'<tr><td>{i+1}</td><td><a href="https://shop.tiktok.com/view/product/12345678901234567{start+i}?token=PRIVATE">{name}</a></td><td>£10</td><td>9k+</td></tr>'
                       for i,name in enumerate(titles))
        page.evaluate("s=>document.body.innerHTML=s", f'<div>{start}-{start+len(titles)-1}/5</div><table><thead><tr><th>排名</th><th>商品</th><th>GMV</th><th>销量</th></tr></thead><tbody>{body}</tbody></table>')
        return page.evaluate(collect)
    first = rank_page(1, ["one","two"])
    assert first["records"][0]["销量原文"] == "9k+"
    assert first["records"][0]["商品链接"] == "https://shop.tiktok.com/view/product/123456789012345671"
    last = rank_page(5, ["five"])
    assert last["pagination"]["page_numbers"] == [1,3] and last["item_count"] == 3, last["pagination"]
    assert any("页码" in w for w in last["pagination"]["warnings"])
    all_rows = rank_page(3, ["three","four"])
    assert all_rows["item_count"] == 5 and all_rows["pagination"]["page_numbers"] == [1,2,3]
    changed = rank_page(3, ["updated","four"])
    assert changed["item_count"] == 5 and changed["records"][2]["商品名称"] == "updated"
    page.evaluate("__crawlHub.clearCollectionData()")
    assert rank_page(1, ["new","batch"])["item_count"] == 2
    print("PASS short final page, gaps, repeated ranks, page replacement, reset, link and units")
    assert not errors, errors
    ctx.close()
    print("PASS close and no page errors")
