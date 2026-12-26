import test from "node:test";
import assert from "node:assert/strict";
import {parseCoordinates as parse} from "specimen-coordinate-parser";

function one(text,options) {
  const {hits}=parse(text,options);
  assert.equal(hits.length,1);
  assert.equal(text.slice(hits[0].start,hits[0].end),hits[0].raw);
  return hits[0];
}
for (const [input,lat,lon,format] of [
  ["北緯35度30分 東経139度45分",35.5,139.75,"dm"],
  ["１３９．７５Ｅ ３５．５Ｎ",35.5,139.75,"dd"],
  ["35°30′00″S 139°45′00″W",-35.5,-139.75,"dms"],
  ["139.75, 35.5",35.5,139.75,"dd"],
  ["N8.25 W113.75",8.25,-113.75,"dd"],
  ["南緯6度15分 西経104度10分30秒",-6.25,-(104+10/60+30/3600),"dms"],
  ["90°00′00″S 180W",-90,-180,"dms"],
  ["6°30.5' N, 103E",6+30.5/60,103,"dm"],
  ["−22.5Ｓ、１２１．１２５Ｅ",-22.5,121.125,"dd"]
]) test("parsed: "+input,()=>{
  const h=one(input);
  assert.equal(h.raw,input);
  assert.equal(h.status,"parsed");
  assert.equal(h.value.format,format);
  assert.ok(Math.abs(h.value.latitude-lat)<1e-8);
  assert.ok(Math.abs(h.value.longitude-lon)<1e-8);
  assert.deepEqual(h.alternatives,[]); assert.deepEqual(h.warnings,[]);
});
test("unmarked axes are genuinely ambiguous until order is supplied",()=>{
  const input="35.5, 45.0", h=one(input);
  const first={latitude:35.5,longitude:45,format:"dd"}, second={latitude:45,longitude:35.5,format:"dd"};
  assert.equal(h.status,"review");assert.equal(h.value,null);
  assert.deepEqual(h.warnings,["AMBIGUOUS_AXIS"]);
  assert.deepEqual(h.alternatives,[first,second]);
  assert.deepEqual(one(input,{order:"lonlat"}).value,second);
  assert.deepEqual(one(input,{order:"latlon"}).value,first);
});
for(const [input,code] of [
  ["-35N 139E","SIGN_CONFLICT"],["+8S 120E","SIGN_CONFLICT"],
  ["35°60′N 139E","INVALID_MINUTE"],["6°-1′S 103E","INVALID_MINUTE"],
  ["2°30′61″N 130E","INVALID_SECOND"],["90°00′01″N 180E","OUT_OF_RANGE"],
  ["35N 181E","OUT_OF_RANGE"],["99N 38E","OUT_OF_RANGE"],
  ["23N 25S","AXIS_CONFLICT"],["35.2N","INCOMPLETE_PAIR"],
  ["8°30.5′12″N 110E","MIXED_PRECISION"]
]) test("review: "+input,()=>{
  const h=one(input); assert.equal(h.raw,input);assert.equal(h.status,"review");assert.equal(h.value,null);
  assert.deepEqual(h.alternatives,[]);assert.ok(h.warnings.includes(code));
});
test("directions are not reversed to rescue an impossible coordinate",()=>{
  assert.equal(one("95N 40E",{order:"lonlat"}).value,null);
  assert.deepEqual(one("120.625, 42.375",{order:"latlon"}).warnings,["OUT_OF_RANGE"]);
});
test("retains original UTF-16 spans in mixed content and multiple results",()=>{
  const raws=["１２．５Ｎ １０３．７５Ｅ","北緯5度30分 東経120度45分"];
  const text="📍e\u0301\r\n"+raws[0]+" ;\r\nsite: "+raws[1]+".";
  const r=parse(text);assert.deepEqual(r,parse(text));
  assert.deepEqual(r.hits.map(h=>h.raw),raws);
  for(const h of r.hits){assert.equal(h.start,text.indexOf(h.raw));assert.equal(text.slice(h.start,h.end),h.raw);}
});
test("empty, non-coordinate numbers, malformed fragments and long unrelated input",()=>{
  for(const s of ["", "　\t", "2024-05-23; 12.VII.1985; BOX-99; No. 1985", "ID 35, 45","ABC12N","35.2.3N","1880, 1881","alpha ".repeat(6000)])
    assert.deepEqual(parse(s),{hits:[]},s.slice(0,60));
});
test("rejects incorrect input type or option",()=>{
  for(const v of [null,undefined,1,{},["35N 139E"]]) assert.throws(()=>parse(v),TypeError);
  assert.throws(()=>parse("",{order:"guess"}),TypeError);
});
test("collection numbers and years do not steal the next real pair",()=>{
  for(const prefix of ["No. 42, ","1758 ","2020, ","BOX-17; "])
    assert.equal(one(prefix+"35N 139E").raw,"35N 139E");
});
test("does not turn decimal-comma groups into unrelated DD pairs",()=>{
  const h=one("35,5, 139,75");
  assert.equal(h.value,null);assert.deepEqual(h.warnings,["AMBIGUOUS_GROUPING"]);assert.deepEqual(h.alternatives,[]);
});
test("DMS and DD endpoints preserve exact bounds and never emit negative zero",()=>{
  for(const [input,lat,lon,format] of [
    ["90°00′00″N 180°00′00″E",90,180,"dms"],
    ["90°00′00″S 180°00′00″W",-90,-180,"dms"],
    ["0°00′00″S 0°00′00″W",0,0,"dms"],
    ["35°59′59.999″N 139°59′59.999″E",35+59/60+59.999/3600,139+59/60+59.999/3600,"dms"],
    ["90, 180",90,180,"dd"],
    ["-90, -180",-90,-180,"dd"],
    ["-35.5, -139.75",-35.5,-139.75,"dd"],
  ]){
    const h=one(input);
    assert.equal(h.status,"parsed",input);
    assert.equal(h.value.format,format,input);
    assert.ok(Math.abs(h.value.latitude-lat)<1e-8,input);
    assert.ok(Math.abs(h.value.longitude-lon)<1e-8,input);
    if(lat===0)assert.equal(Object.is(h.value.latitude,-0),false,input+" lat -0");
    if(lon===0)assert.equal(Object.is(h.value.longitude,-0),false,input+" lon -0");
  }
});
test("additional DMS/Japanese sign and second boundary reviews",()=>{
  for(const [input,code] of [
    ["35°30′60″N 139E","INVALID_SECOND"],
    ["35°30′-1″N 139E","INVALID_SECOND"],
    ["北緯-35度30分 東経139度45分","SIGN_CONFLICT"],
    ["南緯+35度30分 東経139度45分","SIGN_CONFLICT"],
    ["西経+139度45分 北緯35度30分","SIGN_CONFLICT"],
    ["35°30′N","INCOMPLETE_PAIR"],
  ]){
    const h=one(input);
    assert.equal(h.status,"review",input);
    assert.equal(h.value,null,input);
    assert.deepEqual(h.alternatives,[],input);
    assert.ok(h.warnings.includes(code),input+" expected "+code+" got "+h.warnings);
  }
  const badMinSingle=one("35°60′N");
  assert.equal(badMinSingle.status,"review");
  assert.ok(badMinSingle.warnings.includes("INVALID_MINUTE"));
  assert.ok(badMinSingle.warnings.includes("INCOMPLETE_PAIR"));
});
test("does not merge single axes across lines or with bare trailing number",()=>{
  for(const sep of ["\n","\r\n"]){
    const text="N35"+sep+"E139";
    const {hits}=parse(text);
    assert.equal(hits.length,2,sep);
    assert.deepEqual(hits.map(h=>h.raw),["N35","E139"]);
    for(const h of hits){
      assert.equal(h.status,"review");
      assert.deepEqual(h.warnings,["INCOMPLETE_PAIR"]);
      assert.equal(text.slice(h.start,h.end),h.raw);
    }
  }
  const mixed=one("N35 139");
  assert.equal(mixed.raw,"N35");
  assert.equal(mixed.status,"review");
  assert.deepEqual(mixed.warnings,["INCOMPLETE_PAIR"]);
});
test("explicit hemisphere always overrides order option",()=>{
  const h=one("139.75E 35.5N",{order:"latlon"});
  assert.equal(h.status,"parsed");
  assert.equal(h.value.latitude,35.5);
  assert.equal(h.value.longitude,139.75);
});
test("fragmented DMS without minute/second marks never emits a parsed sub-pair",()=>{
  const input="12° 30 00 N 145° 15 00 W";
  const r=parse(input);
  assert.equal(r.hits.some(h=>h.status==="parsed"),false,"unsupported DMS must not produce a parsed fragment");
  assert.equal(r.hits.length,1);
  assert.equal(r.hits[0].raw,input);
  assert.equal(r.hits[0].status,"review");
  assert.equal(r.hits[0].value,null);
  assert.deepEqual(r.hits[0].alternatives,[]);
  assert.ok(r.hits[0].warnings.includes("MALFORMED_DMS"));

  for(const bad of [
    "12° 30 N 145° 15 W",
    "N 12° 30 00 E 145° 15 00",
    "12° 30′ 00 N 145° 15′ 00 W",
    "00 N 145°",
  ]){
    const res=parse(bad);
    assert.equal(res.hits.some(h=>h.status==="parsed"),false,bad);
    for(const h of res.hits){
      assert.equal(h.status,"review",bad);
      assert.equal(h.value,null,bad);
      assert.equal(bad.slice(h.start,h.end),h.raw,bad);
      assert.ok(h.warnings.includes("MALFORMED_DMS"),bad+" got "+h.warnings);
    }
  }
});
test("valid DMS reference pair parses accurately",()=>{
  const h=one("12°30′00″N 145°15′00″W");
  assert.equal(h.status,"parsed");
  assert.deepEqual(h.value,{latitude:12.5,longitude:-145.25,format:"dms"});
  assert.deepEqual(h.alternatives,[]);
  assert.deepEqual(h.warnings,[]);
});
test("explicit non-coordinate measurement context is not parsed as a coordinate",()=>{
  for(const s of [
    "measurements: 12.5,145.25 mm",
    "12.5, 145.25 mm",
    "size: 12.5, 145.25",
    "Dimensions = 12.5, 45.0 cm",
    "体長: 12.5, 45.0",
    "12.5, 45.0 px",
  ]){
    assert.deepEqual(parse(s),{hits:[]},s);
  }
  const mixed=one("measurements: 12.5 mm; 12°30′00″N 145°15′00″W");
  assert.equal(mixed.status,"parsed");
  assert.deepEqual(mixed.value,{latitude:12.5,longitude:-145.25,format:"dms"});
});
test("valid pairs separated from malformed DMS retain both valid pairs and review malformed",()=>{
  for(const sep of ["; ","\n",", "]){
    const text="35N 139E"+sep+"12° 30 00 N 145° 15 00 W"+sep+"12°30′00″N 145°15′00″W";
    const r=parse(text);
    assert.equal(r.hits.length,3,JSON.stringify(sep));
    assert.deepEqual(r.hits.map(h=>h.status),["parsed","review","parsed"]);
    assert.equal(r.hits[0].raw,"35N 139E");
    assert.equal(r.hits[1].raw,"12° 30 00 N 145° 15 00 W");
    assert.equal(r.hits[1].value,null);
    assert.ok(r.hits[1].warnings.includes("MALFORMED_DMS"));
    assert.equal(r.hits[2].raw,"12°30′00″N 145°15′00″W");
    for(const h of r.hits) assert.equal(text.slice(h.start,h.end),h.raw);
  }
});
test("N12 newline E145 never pairs across lines",()=>{
  const text="N12\nE145";
  const r=parse(text);
  assert.equal(r.hits.length,2);
  assert.deepEqual(r.hits.map(h=>h.raw),["N12","E145"]);
  assert.deepEqual(r.hits.map(h=>h.status),["review","review"]);
});
test("emoji, fullwidth digits/hemispheres, CRLF with malformed DMS preserve exact UTF-16 spans",()=>{
  const bad="１２° ３０ ００ Ｎ １４５° １５ ００ Ｗ";
  const good="１２°３０′００″Ｎ １４５°１５′００″Ｗ";
  const text="📍e\u0301\r\n"+bad+"\r\n"+good;
  const r=parse(text);
  assert.deepEqual(r,parse(text));
  assert.equal(r.hits.length,2);
  assert.equal(r.hits[0].raw,bad);
  assert.equal(r.hits[0].status,"review");
  assert.equal(r.hits[0].value,null);
  assert.ok(r.hits[0].warnings.includes("MALFORMED_DMS"));
  assert.equal(r.hits[1].raw,good);
  assert.equal(r.hits[1].status,"parsed");
  assert.deepEqual(r.hits[1].value,{latitude:12.5,longitude:-145.25,format:"dms"});
  for(const h of r.hits) assert.equal(text.slice(h.start,h.end),h.raw);
});
test("issue #2: decimal comma never drops leading digits or silently changes value",()=>{
  const h1=one("35,5°N 139°E");
  assert.equal(h1.start,0);
  assert.equal(h1.end,12);
  assert.equal(h1.raw,"35,5°N 139°E");
  assert.equal(h1.status,"review");
  assert.equal(h1.value,null);
  assert.deepEqual(h1.warnings,["AMBIGUOUS_GROUPING"]);

  for(const input of [
    "35,5°N 139,5°E",
    "35,5°N, 139,5°E",
    "-35,5°N 139°E",
    "+35,5°S 139°E",
    "N35,5 E139",
    "北緯35,5度 東経139度",
  ]){
    const h=one(input);
    assert.equal(h.start,0,input);
    assert.equal(h.end,input.length,input);
    assert.equal(h.raw,input,input);
    assert.equal(h.status,"review",input);
    assert.equal(h.value,null,input);
    assert.ok(h.warnings.includes("AMBIGUOUS_GROUPING"),input+" got "+h.warnings);
  }

  for(const input of ["35.5°N, 139°E","35.5°N,139°E","35°N,139°E"]){
    const h=one(input);
    assert.equal(h.status,"parsed",input);
  }
  assert.deepEqual(one("139.75, 35.5").value,{latitude:35.5,longitude:139.75,format:"dd"});
  const grp=one("35,5, 139,75");
  assert.equal(grp.value,null);
  assert.deepEqual(grp.warnings,["AMBIGUOUS_GROUPING"]);

  const uni="📍e\u0301 35,5°N 139°E";
  const uh=one(uni);
  assert.equal(uh.raw,"35,5°N 139°E");
  assert.equal(uh.start,uni.indexOf("35,5°N 139°E"));
  assert.equal(uh.status,"review");
  assert.equal(uh.value,null);
});
test("issue #1: out-of-range high-precision decimal strings are reviewed, trailing zeros pass",()=>{
  for(const [input,order] of [
    ["90.0000000000000001 N, 10 E","auto"],
    ["90.0000000000000001 S, 10 E","auto"],
    ["10 N, 180.0000000000000001 E","auto"],
    ["10 N, 180.0000000000000001 W","auto"],
    ["-90.0000000000000001, 10","latlon"],
    ["90°00′00.0000000000000001″N 10E","auto"],
  ]){
    const h=one(input,{order});
    assert.equal(h.raw,input,input);
    assert.equal(h.status,"review",input);
    assert.equal(h.value,null,input);
    assert.ok(h.warnings.includes("OUT_OF_RANGE"),input+" got "+h.warnings);
  }

  for(const [input,lat,lon] of [
    ["90.0000000000000000 N, 180.0000000000000000 E",90,180],
    ["90.0000000000000000 S, 180.0000000000000000 W",-90,-180],
    ["90°00′00.0000″N 180°00′00.0000″E",90,180],
  ]){
    const h=one(input);
    assert.equal(h.status,"parsed",input);
    assert.equal(h.value.latitude,lat,input);
    assert.equal(h.value.longitude,lon,input);
  }
});

test("opposite explicit axes separated by a comma remain a coordinate pair", () => {
  for (const [input, latitude, longitude] of [
    ["N35,139E",35,139], ["S35,139W",-35,-139], ["E139,35N",35,139],
  ]) {
    const hit = one(input);
    assert.equal(hit.raw,input);
    assert.equal(hit.status,"parsed",input);
    assert.deepEqual(hit.value,{latitude,longitude,format:"dd"});
  }
});
