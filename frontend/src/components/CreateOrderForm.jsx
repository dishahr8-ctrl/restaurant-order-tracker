import { useState } from 'react';
import { api } from '../api/client';

export default function CreateOrderForm({ onCreated }) {
  const [itemSummary, setItemSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!itemSummary.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createOrder({ itemSummary: itemSummary.trim() });
      setItemSummary('');
      onCreated();
    } catch (err) {
      setError(err.message || 'Could not create order');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="create-order" onSubmit={handleSubmit}>
      <input
        type="text"
        placeholder="e.g. Margherita pizza, table 12"
        value={itemSummary}
        onChange={(e) => setItemSummary(e.target.value)}
        maxLength={500}
        aria-label="Order description"
      />
      <button type="submit" disabled={submitting || !itemSummary.trim()}>
        {submitting ? 'Firing order…' : 'Fire new order'}
      </button>
      {error && <span className="create-order__error">{error}</span>}
    </form>
  );
}
