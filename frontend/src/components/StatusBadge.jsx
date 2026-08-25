const LABELS = {
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
};

export default function StatusBadge({ status }) {
  return <span className={`status-badge status-badge--${status}`}>{LABELS[status] || status}</span>;
}
