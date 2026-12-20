import { useCallback, useEffect, useState } from 'react';
import type { TopicBriefingPayload } from '../types/entities';
import { fetchTopicBriefing } from '../utils/multiCatalogClient';

export function useTopicBriefing(topicId: string) {
  const [state, setState] = useState<{
    topicId: string;
    briefing: TopicBriefingPayload | null;
  }>({ topicId, briefing: null });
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
          setState({ topicId, briefing: data });
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setState({ topicId, briefing: null });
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
  const briefing = state.topicId === topicId ? state.briefing : null;

  return { briefing, loading, error, retry };
}
