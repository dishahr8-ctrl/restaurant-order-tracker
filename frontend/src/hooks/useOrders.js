import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const POLL_INTERVAL_MS = 4000;

/**
 * Loads the order list and keeps it fresh with light polling.
 * Polling (rather than websockets) is a deliberate scope cut for a
 * 2-day project — worth naming as a trade-off in the design doc.
 */
export function useOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const pollRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const result = await api.listOrders({ limit: 100 });
      setOrders(result.data);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    pollRef.current = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(pollRef.current);
  }, [refresh]);

  return { orders, loading, error, refresh };
}
