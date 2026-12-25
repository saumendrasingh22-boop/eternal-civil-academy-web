export const NCERT_SUBJECT_ORDER: string[] = [
  "History",
  "Geography",
  "Polity",
  "Economics",
  "Environment",
  "General Science",
];

export function sortNcertSubjects(subjects: string[]): string[] {
  return [...subjects].sort((a, b) => {
    const ia = NCERT_SUBJECT_ORDER.indexOf(a);
    const ib = NCERT_SUBJECT_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

export const NCERT_SUB_FILTERS: Record<string, string[]> = {
  History: ["Ancient History", "Medieval History", "Modern History"],
  Geography: ["World Geography", "Indian Geography"],
  "General Science": ["Physics", "Chemistry", "Biology"],
};

// Built-in Hindi title fallback for already-published 24 Dec tests whose CMS title used the older English-only format
const LEGACY_TOPIC_HI_MAP: Record<string, string> = {
  "sources of ancient indian history & archaeology": "प्राचीन भारतीय इतिहास के स्रोत एवं पुरातत्व",
  "origin & evolution of the universe, solar system & earth": "ब्रह्मांड, सौरमंडल एवं पृथ्वी की उत्पत्ति व विकास",
  "historical evolution of indian constitution (1773–1947)": "भारतीय संविधान का ऐतिहासिक विकास (1773–1947)",
  "historical evolution of indian constitution (1773-1947)": "भारतीय संविधान का ऐतिहासिक विकास (1773–1947)",
  "introduction to economics, types of economy & national income": "अर्थशास्त्र का परिचय, अर्थव्यवस्था के प्रकार एवं राष्ट्रीय आय",
};

const SUB_PREFIX_RE =
  /^(?:Ancient History|Medieval History|Modern History|World Geography|Indian Geography|Indian Polity|Indian Economy|Environment & Climate Change|Environment|General Science|Physics|Chemistry|Biology|History|Geography|Polity|Economics|प्राचीन भारत(?:ीय इतिहास)?|मध्यकालीन भारत(?:ीय इतिहास)?|आधुनिक भारत(?:ीय इतिहास)?|विश्व भूगोल|भारत का भूगोल|भारतीय भूगोल|भारतीय राजव्यवस्था|भारतीय अर्थव्यवस्था|पर्यावरण एवं पारिस्थितिकी|सामान्य विज्ञान|भौतिक विज्ञान|रसायन विज्ञान|जीव विज्ञान)\s*[:\-–—]\s*/i;

export function formatNcertTopicTitle(meta: {
  title?: string;
  subSubject?: string;
  subject?: string;
}): string {
  let raw = String(meta?.title || "").trim();
  if (!raw) return "Daily NCERT Quiz";

  // Remove trailing "(20 MCQs)" / "(25 MCQs)" / "(20 प्रश्न)"
  raw = raw.replace(/\s*\(\s*\d+\s*(?:MCQs?|Questions?|प्रश्न)\s*\)\s*$/i, "").trim();

  // Strip redundant leading subject/sub-subject prefix like "Ancient History: " or "विश्व भूगोल: "
  raw = raw.replace(SUB_PREFIX_RE, "").trim();

  // Also strip explicit meta.subSubject prefix if present
  const sub = String(meta?.subSubject || "").trim();
  if (sub && raw.toLowerCase().startsWith(sub.toLowerCase() + ":")) {
    raw = raw.slice(sub.length + 1).trim();
  }

  // If already starts with Hindi characters (Devanagari), return cleanly as "हिंदी (English)"
  if (/^[\u0900-\u097F]/.test(raw)) {
    return raw;
  }

  // Check if we have a legacy Hindi fallback for already-published English-only titles
  const mappedHi = LEGACY_TOPIC_HI_MAP[raw.toLowerCase()];
  if (mappedHi) {
    return `${mappedHi} (${raw})`;
  }

  return raw;
}

export function inferNcertSubjectAndSub(meta: {
  subject?: string;
  subSubject?: string;
  title?: string;
  slug?: string;
}): { subject: string; subSubject: string } {
  const directSub = String(meta?.subject || "").trim();
  const directSubSub = String(meta?.subSubject || "").trim();
  if (directSub && directSubSub) {
    return { subject: directSub, subSubject: directSubSub };
  }
  const hay = `${meta?.slug || ""} ${meta?.title || ""} ${directSub} ${directSubSub}`.toLowerCase();

  let subject = directSub;
  let subSubject = directSubSub;

  if (!subSubject) {
    if (/(ancient|प्राचीन|harappa|indus|vedic|maurya|gupta)/.test(hay)) {
      subject = subject || "History";
      subSubject = "Ancient History";
    } else if (/(medieval|मध्यकालीन|sultanate|mughal|bhakti|vijayanagara)/.test(hay)) {
      subject = subject || "History";
      subSubject = "Medieval History";
    } else if (/(modern|आधुनिक|1857|gandhi|congress|british|freedom|independence)/.test(hay)) {
      subject = subject || "History";
      subSubject = "Modern History";
    } else if (/(world geo|विश्व भूगोल|universe|solar system|earth|atmosphere|ocean|plate tectonic)/.test(hay)) {
      subject = subject || "Geography";
      subSubject = "World Geography";
    } else if (/(indian geo|भारत का भूगोल|भारतीय भूगोल|monsoon|himalaya|peninsular|drainage)/.test(hay)) {
      subject = subject || "Geography";
      subSubject = "Indian Geography";
    } else if (/(physics|भौतिक|optics|electricity|mechanics|sound|light)/.test(hay)) {
      subject = subject || "General Science";
      subSubject = "Physics";
    } else if (/(chemistry|रसायन|acid|base|metal|periodic|carbon)/.test(hay)) {
      subject = subject || "General Science";
      subSubject = "Chemistry";
    } else if (/(biology|जीव विज्ञान|cell|human body|genetics|vitamin|disease|plant)/.test(hay)) {
      subject = subject || "General Science";
      subSubject = "Biology";
    }
  }

  if (!subject) {
    if (/(history|इतिहास)/.test(hay)) subject = "History";
    else if (/(geography|भूगोल)/.test(hay)) subject = "Geography";
    else if (/(polity|constitution|संविधान|राजव्यवस्था|parliament)/.test(hay)) subject = "Polity";
    else if (/(econom|अर्थशास्त्र|अर्थव्यवस्था|gdp|rbi|budget|inflation)/.test(hay)) subject = "Economics";
    else if (/(environment|ecology|climate|पर्यावरण|पारिस्थितिकी|biodiversity)/.test(hay)) subject = "Environment";
    else if (/(science|विज्ञान)/.test(hay)) subject = "General Science";
  }

  return { subject, subSubject };
}
