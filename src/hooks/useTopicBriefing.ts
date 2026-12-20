import { useCallback, useEffect, useState } from 'react';
import type { TopicBriefingPayload } from '../types/entities';
import { fetchTopicBriefing } from '../utils/multiCatalogClient';

export function useTopicBriefing(topicId: string) {
  const [briefing, setBriefing] = useState<TopicBriefingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchTopicBriefing(topicId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBriefing(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load live topic briefing.'
          );
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [topicId, retryNonce]);

  const retry = useCallback(() => setRetryNonce((n) => n + 1), []);

  return { briefing, loading, error, retry };
}
