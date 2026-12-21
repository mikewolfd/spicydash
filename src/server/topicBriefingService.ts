import type { CrsTopicsIndexPayload, TopicBriefingPayload } from '../types/entities.ts';
import { getCrsTopicBriefing, getCrsTopicsIndex } from './crsTopicService.ts';

export async function getLiveTopicsIndex(
  forceRefresh = false
): Promise<CrsTopicsIndexPayload> {
  return getCrsTopicsIndex(forceRefresh);
}

export async function getLiveTopicBriefing(
  topicSlug: string,
  forceRefresh = false
): Promise<TopicBriefingPayload | null> {
  return getCrsTopicBriefing(topicSlug, forceRefresh);
}
