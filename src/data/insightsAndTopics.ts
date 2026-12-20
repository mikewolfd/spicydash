import type { TopicLens } from '../types/entities.ts';

// Curated collections open unfiltered dashboards. Indexed policy concepts
// resolve separately through the published topic directory.
export const TOPIC_LENSES: TopicLens[] = [
  {
    id: 'topic-energy', name: 'Energy and clean grid',
    subtitle: 'Explore federal regulatory reviews and lobbying disclosures.',
    keywords: ['energy', 'grid', 'electricity', 'utilities', 'transmission'],
    insightIds: ['insight-money-influence', 'insight-rulemaking'],
  },
  {
    id: 'topic-healthcare', name: 'Health care',
    subtitle: 'Compare drug spending and hospital data, then explore lobbying disclosures.',
    keywords: ['healthcare', 'health', 'hospital', 'hospitals', 'medicare', 'medicaid', 'drugs', 'pharma'],
    insightIds: ['insight-healthcare', 'insight-money-influence'],
  },
  {
    id: 'topic-environment', name: 'Environment and clean water',
    subtitle: 'Explore regulatory reviews and congressional environmental ratings.',
    keywords: ['environment', 'water', 'clean water', 'climate', 'pollution', 'emissions', 'epa'],
    insightIds: ['insight-rulemaking', 'insight-scorecards'],
  },
  {
    id: 'topic-budget', name: 'Federal budget and spending',
    subtitle: 'Explore federal budget history and lobbying expenditures.',
    keywords: ['budget', 'taxes', 'tax', 'spending', 'deficit', 'debt'],
    insightIds: ['insight-budget', 'insight-money-influence'],
  },
];
