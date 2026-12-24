export interface TrendingSubjectMeta {
  slug: string;
  titleEn: string;
  titleHi: string;
  shortEn: string;
  shortHi: string;
  badge: string;
  descriptionEn: string;
  descriptionHi: string;
}

export interface TopicArticleEntry {
  codeEn: string;
  codeHi: string;
  importance?: "V Imp" | "Imp";
  textEn: string;
  textHi: string;
  noteEn?: string;
  noteHi?: string;
}

export interface TopicCalloutBox {
  titleEn: string;
  titleHi: string;
  bodyEn: string[];
  bodyHi: string[];
}

export interface TopicFaq {
  qEn: string;
  qHi: string;
  aEn: string;
  aHi: string;
}

export interface TrendingTopicArticle {
  slug: string;
  subjectSlug: string;
  partBadgeEn: string;
  partBadgeHi: string;
  articleRange: string;
  titleEn: string;
  titleHi: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  introEn: string;
  introHi: string;
  entries: TopicArticleEntry[];
  callouts?: TopicCalloutBox[];
  faqs: TopicFaq[];
}
