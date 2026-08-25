import OrderCard from './OrderCard';

const COLUMNS = [
  { status: 'preparing', title: 'Preparing' },
  { status: 'ready', title: 'Ready' },
  { status: 'completed', title: 'Completed' },
];

export default function OrderList({ orders, onAdvance }) {
  return (
    <div className="board">
      {COLUMNS.map((col) => {
        const columnOrders = orders.filter((o) => o.status === col.status);
        return (
          <section className="board__column" key={col.status}>
            <h2 className="board__column-title">
              {col.title}
              <span className="board__count">{columnOrders.length}</span>
            </h2>
            <div className="board__column-body">
              {columnOrders.length === 0 && (
                <p className="board__empty">No orders here.</p>
              )}
              {columnOrders.map((order) => (
                <OrderCard key={order.id} order={order} onAdvance={onAdvance} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
