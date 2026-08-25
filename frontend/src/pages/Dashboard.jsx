import { api, setToken, setStoredUser } from '../api/client';
import { useOrders } from '../hooks/useOrders';
import OrderList from '../components/OrderList';
import CreateOrderForm from '../components/CreateOrderForm';

export default function Dashboard({ user, onLogout }) {
  const { orders, loading, error, refresh } = useOrders();

  async function handleAdvance(orderId, nextStatus) {
    try {
      await api.updateOrderStatus(orderId, nextStatus);
      refresh();
    } catch (err) {
      // Refresh regardless of outcome so the board reflects whichever
      // staff member's update actually won the race.
      refresh();
      throw err;
    }
  }

  function handleLogout() {
    setToken(null);
    setStoredUser(null);
    onLogout();
  }

  return (
    <div className="dashboard">
      <header className="dashboard__header">
        <div>
          <h1>Kitchen Board</h1>
          <p className="dashboard__user">Signed in as {user.name || user.email}</p>
        </div>
        <button className="dashboard__logout" onClick={handleLogout}>
          Sign out
        </button>
      </header>

      <CreateOrderForm onCreated={refresh} />

      {error && <p className="dashboard__error">⚠ {error}</p>}
      {loading ? (
        <p className="dashboard__loading">Loading orders…</p>
      ) : (
        <OrderList orders={orders} onAdvance={handleAdvance} />
      )}
    </div>
  );
}
