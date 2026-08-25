import { useState } from 'react';
import { getStoredUser } from './api/client';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import './styles.css';

export default function App() {
  const [user, setUser] = useState(getStoredUser());

  if (!user) {
    return <Login onAuthenticated={setUser} />;
  }

  return <Dashboard user={user} onLogout={() => setUser(null)} />;
}
