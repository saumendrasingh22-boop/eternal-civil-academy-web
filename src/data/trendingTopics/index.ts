import type { TrendingSubjectMeta, TrendingTopicArticle } from "./types";
import { POLITY_TOPICS_PART_1_TO_5 } from "./polityPart1To5";
import { POLITY_TOPICS_PART_6_TO_22 } from "./polityPart6To22";

export * from "./types";

export const TRENDING_SUBJECTS: TrendingSubjectMeta[] = [
  {
    slug: "indian-polity",
    titleEn: "Indian Constitution — Important Articles & Parts (1 to 395)",
    titleHi: "भारतीय संविधान के प्रमुख अनुच्छेद और भाग (1 से 395)",
    shortEn: "Constitution Articles & Parts",
    shortHi: "भारतीय संविधान के प्रमुख अनुच्छेद और भाग",
    badge: "Indian Polity • Articles 1–395 • 21 Topics",
    descriptionEn:
      "Complete exam-oriented bilingual breakdown of Indian Constitution Articles 1 to 395 and Parts divided into 21 focused, high-yield topics for UPSC CSE, UPPSC PCS, BPSC, MPPSC, and RO/ARO.",
    descriptionHi:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC एवं RO/ARO के लिए भारतीय संविधान के प्रमुख अनुच्छेद (1 से 395) और भाग का 21 सटीक, द्विभाषी (हिन्दी + English) टॉपिक्स में परीक्षा-उपयोगी संकलन।",
  },
];

export const ALL_TRENDING_TOPICS: TrendingTopicArticle[] = [
  ...POLITY_TOPICS_PART_1_TO_5,
  ...POLITY_TOPICS_PART_6_TO_22,
];

export function getAllTrendingTopics(): TrendingTopicArticle[] {
  return ALL_TRENDING_TOPICS;
}

export function getSubjectMeta(subjectSlug: string): TrendingSubjectMeta | undefined {
  return TRENDING_SUBJECTS.find((s) => s.slug === subjectSlug);
}

export function getTopicsBySubject(subjectSlug: string): TrendingTopicArticle[] {
  return ALL_TRENDING_TOPICS.filter((t) => t.subjectSlug === subjectSlug);
}

export function getTopicBySlug(
  subjectSlug: string,
  slug: string
): TrendingTopicArticle | undefined {
  return ALL_TRENDING_TOPICS.find(
    (t) => t.subjectSlug === subjectSlug && t.slug === slug
  );
}
