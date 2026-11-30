import React, { useState } from "react";
import Loading from "./shared/Loading";
import { useAuth } from "../context/AuthContext";
import location from "../utils/location";
import { Eye, EyeOff } from 'lucide-react';

// embedded: the /auth page already provides the card and heading, so the
// form renders without its own box and "Log In" title there.
const LoginForm = ({ onSwitchToSignUp, showAlert, embedded = false }) => {
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const validate = () => {
    if (!formData.email.trim()) return "Email is required";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return "Enter a valid email";
    if (!formData.password.trim()) return "Password is required";
    if (formData.password.length < 6) return "Password must be at least 6 characters";
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const error = validate();
    if (error) {
      showAlert(error, "error");
      return;
    }
    setLoading(true);
    try {
      // Whatever we already know, never a prompt: nobody is signed in yet, so
      // the consent bar can't be shown to explain it. It asks once you're in.
      const locationData = await location({ ask: false });
      const body = { ...locationData, ...formData };
      const res = await fetch(`${import.meta.env.VITE_SERVER}api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok) {
        showAlert(data.message || "Login failed — wrong email or password", "error");
        return;
      }
      login(data.user, data.token);
      showAlert("Login successful!", "success");
    } catch (err) {
      setLoading(false);
      showAlert("Server error. Try again later.", "error");
    }
  };

  return (
    <div className={embedded ? "relative w-full" : "relative w-full max-w-md mx-auto mt-8"}>
      {!embedded && (
        <div
          className="absolute inset-0 backdrop-blur-2xl rounded-3xl shadow-2xl"
          style={{ backgroundColor: "var(--form-bg)" }}
        />
      )}
      {loading && <Loading />}
      <form
        onSubmit={handleSubmit}
        className={`relative z-10 text-[var(--text-main)] space-y-5 ${embedded ? "" : "p-2 sm:p-4"}`}
      >
        {!embedded && (
          <h2 className="text-2xl font-bold text-center" style={{ color: "var(--color-text)" }}>
            Log In
          </h2>
        )}

        <input
          type="email"
          name="email"
          placeholder="Email Address"
          value={formData.email}
          onChange={handleChange}
          className="w-full p-3 rounded-xl bg-[var(--input-bg)] text-[var(--input-text)] shadow-[var(--input-shadow)] placeholder-white/70 focus:outline-none"
        />

        <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete="off"
            placeholder="Password"
            value={formData.password}
            onChange={handleChange}
            className="w-full p-3 rounded-xl bg-[var(--input-bg)] text-[var(--input-text)] shadow-[var(--input-shadow)] placeholder-white/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-1/2 -translate-y-1/2 transform text-white/70 hover:text-white transition-colors"
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        <button
          type="submit"
          className="w-full py-3 bg-[var(--accent)] hover:bg-[var(--primary-color)] text-white font-semibold rounded-xl transition"
        >
          Login
        </button>

        <p className="text-center text-sm text-white/70">
          Don't have an account?{" "}
          <button
            type="button"
            className="text-[var(--text-main)] font-medium underline"
            onClick={onSwitchToSignUp}
          >
            Sign up here
          </button>
        </p>
      </form>
    </div>
  );
};

export default LoginForm;