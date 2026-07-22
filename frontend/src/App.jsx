import { useEffect, useState } from "react";
import {
  queueTransaction,
  getQueuedTransactions,
  removeQueuedTransaction,
} from "./offlineQueue";

function App() {
  const [data, setData] = useState({
    balance: 0,
    savings: 0,
    marketTrend: "Loading...",
  });
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState([]);
  const [form, setForm] = useState({ amount: "", category: "", type: "expense" });

  // 1. Reusable fetch function
  const fetchDashboardData = () => {
    fetch("http://localhost:5000/api/dashboard")
      .then((res) => {
        if (!res.ok) throw new Error("Network response was not ok");
        return res.json();
      })
      .then((data) => {
        setData(data);
      })
      .catch((err) => {
        console.log(
          "Failed to fetch live data. App is currently running in offline mode.",
          err,
        );
        // Ensure UI accurately reflects offline state even if navigator.onLine gave a false positive
        setIsOnline(false);
      });
  };

  // Refresh the pending-transactions list from IndexedDB
  const refreshPending = () => {
    getQueuedTransactions()
      .then(setPending)
      .catch(() => {});
  };

  // Send every queued transaction to the backend, one at a time so a single
  // failure doesn't block or drop the others — failed ones stay queued for
  // the next 'online' event.
  const drainQueue = async () => {
    const queued = await getQueuedTransactions();
    for (const tx of queued) {
      try {
        const res = await fetch("http://localhost:5000/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: tx.amount,
            category: tx.category,
            date: tx.date,
            type: tx.type,
          }),
        });
        if (!res.ok) throw new Error("Server rejected transaction");
        await removeQueuedTransaction(tx.id);
      } catch (err) {
        console.log(
          "Still failing to sync queued transaction, will retry next 'online' event",
          tx.id,
          err,
        );
      }
    }
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0 || !form.category) return;

    const payload = {
      amount,
      category: form.category,
      type: form.type,
      date: new Date().toISOString(),
    };
    setForm({ amount: "", category: "", type: "expense" });

    if (!isOnline) {
      const record = await queueTransaction(payload);
      setPending((prev) => [...prev, record]);
      return;
    }

    try {
      const res = await fetch("http://localhost:5000/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Server error");
      const { dashboard } = await res.json();
      setData(dashboard);
    } catch (err) {
      console.log("Online POST failed unexpectedly, queueing for retry.", err);
      const record = await queueTransaction(payload);
      setPending((prev) => [...prev, record]);
    }
  };

  useEffect(() => {
    // 2. Listen to connectivity changes
    const goOnline = () => {
      setIsOnline(true);
      drainQueue().then(() => {
        refreshPending();
        fetchDashboardData(); // Automatically fetch fresh data when internet drops back in!
      });
    };

    const goOffline = () => setIsOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    // 3. Initial fetch on mount
    fetchDashboardData();
    refreshPending(); // Show anything queued from a previous offline session

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return (
    <div style={styles.container}>
      {/* Network Status Badge */}
      <div
        style={{
          ...styles.badge,
          backgroundColor: isOnline ? "#10B981" : "#EF4444",
        }}
      >
        {isOnline
          ? "● Online (Real-time data)"
          : "● Offline (Viewing saved data)"}
      </div>

      <header style={styles.header}>
        <h1>Finance Dashboard</h1>
        <p>Progressive Web App</p>
      </header>

      <div style={styles.grid}>
        <div style={styles.card}>
          <h3>Total Balance</h3>
          <p style={styles.amount}>${data.balance?.toLocaleString()}</p>
        </div>
        <div style={styles.card}>
          <h3>Savings Goals</h3>
          <p style={styles.amount}>${data.savings?.toLocaleString()}</p>
        </div>
        <div style={styles.card}>
          <h3>Market Sentiment</h3>
          <p style={{ ...styles.amount, color: "#6366F1" }}>
            {data.marketTrend}
          </p>
        </div>
      </div>

      <form style={styles.form} onSubmit={handleAddTransaction}>
        <h3>Add Transaction</h3>
        <div style={styles.formRow}>
          <input
            style={styles.input}
            type="number"
            step="0.01"
            placeholder="Amount"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <input
            style={styles.input}
            type="text"
            placeholder="Category"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <select
            style={styles.input}
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
          <button style={styles.submitButton} type="submit">
            Add
          </button>
        </div>
      </form>

      {pending.length > 0 && (
        <div style={styles.pendingBox}>
          <h3>Pending sync ({pending.length})</h3>
          <ul style={styles.pendingList}>
            {pending.map((tx) => (
              <li key={tx.id}>
                {tx.category} — {tx.type === "expense" ? "-" : "+"}${tx.amount}{" "}
                — waiting to sync
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    fontFamily: "Arial, sans-serif",
    padding: "2rem",
    maxWidth: "800px",
    margin: "0 auto",
    color: "#333",
  },
  badge: {
    color: "white",
    padding: "0.5rem 1rem",
    borderRadius: "20px",
    width: "fit-content",
    fontWeight: "bold",
    marginBottom: "1rem",
    transition: "0.3s",
  },
  header: { marginBottom: "2rem" },
  grid: { display: "flex", gap: "1rem", flexWrap: "wrap" },
  card: {
    flex: "1 1 200px",
    padding: "1.5rem",
    borderRadius: "10px",
    boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
    backgroundColor: "#f9f9f9",
  },
  amount: { fontSize: "1.8rem", fontWeight: "bold", margin: "0.5rem 0 0 0" },
  form: {
    marginTop: "2rem",
    padding: "1.5rem",
    borderRadius: "10px",
    backgroundColor: "#f9f9f9",
    boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
  },
  formRow: { display: "flex", gap: "0.75rem", flexWrap: "wrap" },
  input: {
    flex: "1 1 120px",
    padding: "0.6rem",
    borderRadius: "6px",
    border: "1px solid #ddd",
    fontSize: "1rem",
  },
  submitButton: {
    padding: "0.6rem 1.2rem",
    borderRadius: "6px",
    border: "none",
    backgroundColor: "#4f46e5",
    color: "white",
    fontWeight: "bold",
    cursor: "pointer",
  },
  pendingBox: {
    marginTop: "1.5rem",
    padding: "1rem 1.5rem",
    borderRadius: "10px",
    backgroundColor: "#fffbeb",
    border: "1px solid #fde68a",
  },
  pendingList: { margin: "0.5rem 0 0", paddingLeft: "1.2rem" },
};

export default App;
