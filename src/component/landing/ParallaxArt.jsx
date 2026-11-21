import React, { useEffect, useRef, useState } from "react";
import useParallax from "../../hooks/useParallax";
import "./landing.css";

/** An illustration that tilts with the device and follows the pointer. */
export default function ParallaxArt({ children, className = "", label }) {
  const ref = useRef(null);
  useParallax(ref);
  return (
    <div ref={ref} className={`plx-panel ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <div className="plx-scene">{children}</div>
    </div>
  );
}

/** Fades/slides its children in the first time they scroll into view. */
export function Reveal({ children, className = "", as: Tag = "div", delay = 0 }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setInView(true); io.disconnect(); }
    }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${inView ? "is-in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  );
}
