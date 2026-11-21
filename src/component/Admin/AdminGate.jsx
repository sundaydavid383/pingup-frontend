import React, { createContext, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import "./admin.css";

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

/** Server-verified role check — the client-side user object is never trusted for access. */
export default function AdminGate({ children }) {
  const [state, setState] = useState({ loading: true, admin: null, denied: false });

  useEffect(() => {
    let alive = true;
    axiosBase
      .get("/api/admin/me")
      .then((r) => alive && setState({ loading: false, admin: r.data.user, denied: false }))
      .catch(() => alive && setState({ loading: false, admin: null, denied: true }));
    return () => { alive = false; };
  }, []);

  if (state.loading) {
    return (
      <div className="ad-gate">
        <div className="ad-spinner" aria-label="Checking access" />
      </div>
    );
  }
  if (state.denied) {
    return (
      <div className="ad-gate">
        <div className="ad-gate-card">
          <ShieldOff size={28} />
          <h1 className="sc-display">Admins only</h1>
          <p>Your account doesn’t have access to the admin console. If you think it should, ask an existing admin to change your role.</p>
          <Link to="/" className="ad-btn ad-btn-primary">Back to SpringsCircle</Link>
        </div>
      </div>
    );
  }
  return <AdminContext.Provider value={state.admin}>{children}</AdminContext.Provider>;
}
