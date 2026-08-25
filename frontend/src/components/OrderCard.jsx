import { useState } from 'react';
import StatusBadge from './StatusBadge';

const NEXT_STATUS = {
  preparing: { value: 'ready', label: 'Mark Ready' },
  ready: { value: 'completed', label: 'Mark Completed' },
  completed: null,
};

export default function OrderCard({ order, onAdvance }) {
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(null);
  const next = NEXT_STATUS[order.status];

  async function handleAdvance() {
    if (!next || busy) return;
    setBusy(true);
    setConflict(null);
    try {
      await onAdvance(order.id, next.value);
    } catch (err) {
      // 409 = another staff member already moved this order.
      // Surface it in-place rather than a generic alert, and the
      // list refresh (triggered by the caller) will resync the badge.
      if (err.code === 'INVALID_TRANSITION') {
        setConflict(err.message);
      } else {
        setConflict(err.message || 'Update failed');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="ticket">
      <header className="ticket__header">
        <span className="ticket__number">#{order.order_number}</span>
        <StatusBadge status={order.status} />
      </header>

      <p className="ticket__summary">{order.item_summary}</p>

      <footer className="ticket__footer">
        {next ? (
          <button className="ticket__action" onClick={handleAdvance} disabled={busy}>
            {busy ? 'Updating…' : next.label}
          </button>
        ) : (
          <span className="ticket__done">Order complete</span>
        )}
      </footer>

      {conflict && <p className="ticket__conflict">⚠ {conflict}</p>}
    </article>
  );
}
