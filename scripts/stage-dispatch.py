"""Prepare the two legacy dispatch sheets for local read-only comparison."""
import json
import sys
from pathlib import Path
import re
import zipfile
from datetime import date, timedelta
from collections import Counter
from xml.etree import ElementTree as ET

SHEETS = {"BID": "TLI Dispatch 26-27(BID)", "TVPB": "TLI Dispatch 26-27(TVP-B)"}
HEADERS = ["S.No","Month","Year","Invoice_Date","Dispatch_Date","Dispatched_From",
           "Consigner","Consignee","Load No","Trip No","CNS_Date","CNS_Number","Carrier_No",
           "CBU's Count","VIN_Number","Sales_Model","Engine No","Dealer_Name",
           "Destination_City","Exclusive Group","DATE OF DELIVERY AS PER TT","Remarks"]
KEYS = ["serial","month","year","invoice","dispatch","origin","consigner","consignee","load","trip",
        "created","cns","vehicle","count","vin","model","engine","dealer","city","group","delivery","remarks"]

def read_sheet(xml, strings, source):
    # Drop the formatted-only tail before parsing. Retain explicit merges separately.
    end = xml.find(b"</row>", max(xml.rfind(b"</v>"),xml.rfind(b"</is>"),xml.rfind(b"</f>")))
    if end < 0 or end > 32_000_000:
        raise ValueError("Check populated sheet size and layout")
    rows = {}
    for blob in xml[:end].split(b"</row>"):
        if b"<v>" not in blob and b"<is>" not in blob:
            continue
        row = ET.fromstring(re.sub(rb'\b(?:x14ac|xr):',b'',blob[blob.rfind(b"<row "):])+b"</row>")
        line = int(row.attrib["r"])
        values = {}
        for c in row.findall("c"):
            col = c.attrib["r"].rstrip("0123456789")
            kind = c.get("t")
            v = c.findtext("v") or ""
            if kind == "s":
                v = strings[int(v)]
            elif kind == "inlineStr":
                v = "".join(c.itertext())
            if v.strip():
                values[col] = (v.strip(), c.find("f") is not None, kind=="e")
        rows[line] = values
    keys,headers = KEYS.copy(),HEADERS.copy()
    if source == "TVPB":
        headers[0] = "Sl.No"
        headers.insert(-1,"SEC_TPT_FRET")
        keys.insert(-1,"freight")
    columns = {chr(65+i):k for i,k in enumerate(keys)}
    for col,head in zip(columns,headers):
        if rows[1].get(col,("",))[0] != head:
            raise ValueError(f"{source} column {col} must be {head}")
    merged = {}
    last=max(rows)
    for col,start,other,stop in re.findall(rb'<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"',xml):
        if col!=other or col.decode() not in columns:
            continue
        for n in range(int(start)+1,min(int(stop),last)+1):
            merged[n,col.decode()] = int(start)
    output = []
    for n,raw in rows.items():
        if n==1 or not set(raw).intersection("DEIJLMOQP"):
            continue
        item = dict(line=n,source=source,merged={},formula=[],errors=[])
        for col,key in columns.items():
            anchor = merged.get((n,col),n)
            if anchor!=n:
                item["merged"][key] = anchor
            value,formula,error = rows.get(anchor,{}).get(col,("",False,False))
            if formula:
                item["formula"].append(key)
            if error:
                item["errors"].append(key)
                value = ""
            if key in ("invoice","dispatch","created","delivery") and re.fullmatch(r"\d{5}(\.\d+)?",value):
                value = str(date(1899,12,30)+timedelta(days=int(float(value))))
            item[key]=value
        output.append(item)
    return output

def prepare(path):
    with zipfile.ZipFile(path) as z:
        if sum(x.file_size for x in z.infolist())>500_000_000:
            raise ValueError("Check workbook size")
        book=ET.fromstring(z.read("xl/workbook.xml"))
        if any(x.get("date1904") in ("true","1") for x in book.iterfind("{*}workbookPr")):
            raise ValueError("1904 dates require conversion")
        rels={e.get("Id"):e.get("Target") for e in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
        sheets={s.get("name"):rels[s.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]] for s in book.findall("{*}sheets/{*}sheet")}
        strings=["".join(e.text or "" for e in si.iterfind(".//{*}t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        output=[]
        for source,name in SHEETS.items():
            part=sheets[name]
            rows=read_sheet(z.read(part.lstrip("/") if part.startswith("/") else "xl/"+part),strings,source)
            output.extend(rows)
            print(source,len(rows),Counter(r["month"] for r in rows),"VIN missing",sum(not r["vin"] for r in rows),
                  "trip missing",sum(not r["trip"] for r in rows),"cached VIN",sum("vin" in r["formula"] for r in rows),
                  "invoice months",Counter(r["invoice"][:7] for r in rows))
        return dict(file=path.name,rows=output)

if __name__=="__main__":
    snapshot=prepare(Path(sys.argv[1]))
    if "--stage" in sys.argv:
        dest=Path(__file__).resolve().parents[1]/"data"/"access"/"dispatch-history.json"
        dest.parent.mkdir(exist_ok=True,parents=True)
        with dest.open("x",encoding="utf8") as f:
            json.dump(snapshot,f,ensure_ascii=False,separators=(",",":"))
