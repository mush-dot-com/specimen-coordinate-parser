// Only replace single UTF-16 code units: offsets always refer to the original text.
function fold(text) {
  return text.replace(/[！-～]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/−/gu, "-").replace(/、/gu, ",");
}
const H = "[\\t \\u00a0\\u3000]*";
const NUM = "[+-]?\\d+(?:\\.\\d+)?";
const PREFIX = "(?:北緯|南緯|東経|西経|[NSEW])";
const BODY = NUM + "(?:" + H + "[°度](?:" + H + NUM + H + "(?:['′分])(?:" + H + NUM + H + '(?:["″秒]))?)?)?';
// Prefer a prefix for N12 E34 and a suffix for 12N 34E.
const ATOM = PREFIX + H + BODY + "|" + BODY + "(?:" + H + "[NSEW](?![A-Za-z]))?";
const AXIS = { N:"lat", S:"lat", 北緯:"lat", 南緯:"lat", E:"lon", W:"lon", 東経:"lon", 西経:"lon" };
const NEGATIVE = new Set(["S","W","南緯","西経"]);
const DIRECTIONS = /北緯|南緯|東経|西経|[NSEW]/i;

function readAtom(raw, start) {
  const direction = raw.match(DIRECTIONS)?.[0].toUpperCase();
  const [degrees, minute, second] = raw.match(/[+-]?\d+(?:\.\d+)?/g);
  const warnings = [];
  if (direction && (degrees.startsWith("-") && !NEGATIVE.has(direction) ||
                    degrees.startsWith("+") && NEGATIVE.has(direction))) warnings.push("SIGN_CONFLICT");
  if (minute && (+minute < 0 || +minute >= 60)) warnings.push("INVALID_MINUTE");
  if (second && (+second < 0 || +second >= 60)) warnings.push("INVALID_SECOND");
  if ((minute && degrees.includes(".")) || (second && minute.includes("."))) warnings.push("MIXED_PRECISION");
  const abs = Math.abs(+degrees) + Number(minute || 0)/60 + Number(second || 0)/3600;
  const hasDirection = Boolean(direction);
  const hasDegree = /[°度]/u.test(raw);
  return {
    start, end:start+raw.length, axis:AXIS[direction],
    explicit:hasDirection || hasDegree,
    hasDirection, hasDegree,
    hasSuffixDirection:/[NSEW]$/i.test(raw),
    signed:/^[+-]/.test(raw),
    integer:!degrees.includes("."),
    number:(direction ? NEGATIVE.has(direction) : degrees.startsWith("-")) && abs !== 0 ? -abs : abs,
    precision:second ? 2 : minute ? 1 : 0, warnings
  };
}

const commaGap = /^[\t \u00a0\u3000]*,[\t \u00a0\u3000]*$/u;
const spaceGap = /^[\t \u00a0\u3000]+$/u;
const nonCoordPrefix = /(?:^|[^\p{L}\p{N}_])(?:measurements?|dimensions?|size|length|width|height|wingspan|scale|weight|mass|altitude|elevation|depth|temp(?:erature)?|counts?|寸法|体長|体幅|翅開長|測定値?|標高|高度|重量|サイズ)[\t \u00a0\u3000]*[:=][\t \u00a0\u3000]*$/iu;
const nonCoordUnit = /^[\t \u00a0\u3000]*(?:mm|cm|km|um|µm|μm|nm|px|pt|mg|kg|ml|mL|in|ft|yd|oz|lb|dpi|ppi|Hz|℃|°C|°F)(?![A-Za-z0-9_°'′"″])/u;

// Collapse fragmented DMS expressions (e.g. "12° 30 00 N") before pairing so an
// inner fragment like "00 N 145°" can never be mistaken for a valid DD pair.
function collapseMalformedDms(atoms, s) {
  const isBarePairStart = idx =>
    !atoms[idx].explicit && Boolean(atoms[idx+1]) && !atoms[idx+1].explicit &&
    commaGap.test(s.slice(atoms[idx].end, atoms[idx+1].start));
  const collapsed = [];
  for (let i=0; i<atoms.length; i++) {
    const a = atoms[i];
    if (!a.hasDegree) {
      collapsed.push(a);
      continue;
    }
    let last = i;
    const warnings = [...a.warnings];
    let axis = a.axis;
    let hasDirection = a.hasDirection;
    while (last+1 < atoms.length) {
      const next = atoms[last+1];
      if (!spaceGap.test(s.slice(atoms[last].end, next.start))) break;
      if (!next.explicit && !next.signed && !isBarePairStart(last+1)) {
        warnings.push(...next.warnings);
        last++;
        continue;
      }
      if (!hasDirection && !next.hasDegree && next.hasSuffixDirection) {
        warnings.push(...next.warnings);
        axis = next.axis;
        hasDirection = true;
        last++;
        break;
      }
      break;
    }
    if (last > i) {
      const endAtom = atoms[last];
      collapsed.push({
        start:a.start, end:endAtom.end, axis,
        explicit:true, hasDirection, hasDegree:true,
        hasSuffixDirection:endAtom.hasSuffixDirection,
        signed:a.signed, integer:false, number:NaN, precision:2,
        warnings:[...new Set([...warnings, "MALFORMED_DMS"])],
      });
      i = last;
    } else {
      collapsed.push(a);
    }
  }
  return collapsed;
}

function evaluate(a, b, order) {
  const inRange = (n, limit) => Number.isFinite(n) && Math.abs(n) <= limit;
  const warnings = [...new Set([...(a.warnings), ...(b?.warnings || [])])];
  const review = (reasons, alternatives=[]) => ({status:"review",value:null,alternatives,warnings:reasons});
  if (warnings.includes("MALFORMED_DMS")) return review(warnings);
  if (!b) {
    if (a.axis && !inRange(a.number,a.axis==="lat"?90:180)) warnings.push("OUT_OF_RANGE");
    return review([...warnings,"INCOMPLETE_PAIR"]);
  }
  if (a.axis && a.axis===b.axis) warnings.push("AXIS_CONFLICT");
  if (warnings.length) return review(warnings);
  // A declared hemisphere always identifies its axis; order is for unmarked pairs.
  const format = ["dd","dm","dms"][Math.max(a.precision,b.precision)];
  const candidates = [];
  for (const orientation of ["latlon","lonlat"]) {
    const [lat, lon] = orientation==="latlon" ? [a,b] : [b,a];
    if (lat.axis==="lon" || lon.axis==="lat") continue;
    if (!lat.axis && !lon.axis && order!=="auto" && orientation!==order) continue;
    if (inRange(lat.number,90) && inRange(lon.number,180))
      candidates.push({latitude:lat.number, longitude:lon.number, format});
  }
  if (!candidates.length) return review(["OUT_OF_RANGE"]);
  if (candidates.length>1) return review(["AMBIGUOUS_AXIS"],candidates);
  return {status:"parsed",value:candidates[0],alternatives:[],warnings:[]};
}

export function parseCoordinates(text, {order="auto"}={}) {
  if (typeof text!=="string") throw new TypeError("text must be a string");
  if (!["auto","latlon","lonlat"].includes(order)) throw new TypeError("invalid axis order");
  const s = fold(text);
  const rawAtoms = [];
  // Word and unit boundaries prevent a partial parse inside dates, IDs, and malformed DMS.
  const scan = new RegExp("(?<![A-Za-z0-9_+.°'′\\x22″/–−-])(?:" + ATOM +
    ")(?![A-Za-z0-9_°'′\\x22″度分秒/–−-]|\\.\\d)", "giu");
  for (const m of s.matchAll(scan)) {
    const atom = readAtom(m[0],m.index);
    // Catalog prefixes and four-digit years are not an unmarked coordinate axis.
    const labelNumber = /(?:\bNo\.?|\b(?:ID|CAT|BOX)[-:#]?)\s*$/i.test(s.slice(Math.max(0,atom.start-12),atom.start));
    if (!atom.explicit && (labelNumber || atom.integer && Math.abs(atom.number)>999)) continue;
    rawAtoms.push(atom);
  }
  const atoms = collapseMalformedDms(rawAtoms, s);
  const hits = [];
  const append = (a,last,result) => hits.push({start:a.start,end:last.end,raw:text.slice(a.start,last.end),...result});
  for (let i=0; i<atoms.length; i++) {
    const a=atoms[i], b=atoms[i+1];
    const gap=b ? s.slice(a.end,b.start) : "";
    const bothMarked=a.explicit && b?.explicit;
    const bothBare=!a.explicit && b && !b.explicit;
    // Mixed marked/bare axes can borrow an unrelated specimen number. Do not join them.
    if (bothMarked && (commaGap.test(gap) || spaceGap.test(gap))) {
      // One side having only a hemisphere and the other only a degree mark is a malformed fragment.
      if (a.hasDirection !== b.hasDirection && a.hasDegree !== b.hasDegree) {
        const warnings = [...new Set([...a.warnings, ...b.warnings, "MALFORMED_DMS"])];
        append(a,b,{status:"review",value:null,alternatives:[],warnings});
      } else {
        append(a,b,evaluate(a,b,order));
      }
      i++;
    } else if (bothBare && commaGap.test(gap)) {
      let last=i+1;
      while (atoms[last+1] && !atoms[last+1].explicit && commaGap.test(s.slice(atoms[last].end,atoms[last+1].start))) last++;
      const before = s.slice(Math.max(0,a.start-32),a.start);
      const after = s.slice(atoms[last].end,atoms[last].end+16);
      if (nonCoordPrefix.test(before) || nonCoordUnit.test(after)) {
        i=last;
        continue;
      }
      // A decimal-comma or an unstructured list is not two independently established DD pairs.
      if (last!==i+1) append(a,atoms[last],{status:"review",value:null,alternatives:[],warnings:["AMBIGUOUS_GROUPING"]});
      else append(a,b,evaluate(a,b,order));
      i=last;
    } else if (a.explicit) {
      append(a,a,evaluate(a,undefined,order));
    }
  }
  return {hits};
}
