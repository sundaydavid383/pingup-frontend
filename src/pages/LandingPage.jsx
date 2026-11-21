import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import LandingNavbar from '../component/landing/LandingNavbar';
import HeroSection from '../component/landing/HeroSection';
import ProblemSection from '../component/landing/ProblemSection';
import FeatureGrid from '../component/landing/FeatureGrid';
import { VoiceSpotlight, ChatSpotlight, GrowthSpotlight } from '../component/landing/Spotlight';
import HowItWorks from '../component/landing/HowItWorks';
import CommunityPreview from '../component/landing/CommunityPreview';
import FinalCTA from '../component/landing/FinalCTA';
import LandingFooter from '../component/landing/Footer';
import AuthModal from '../component/landing/AuthModal';
import { scrollToSection } from '../component/landing/landingStyles';

const LandingPage = () => {
  const [authMode, setAuthMode] = useState(null); // null | "login" | "signup"
  const { hash } = useLocation();

  const openAuth = useCallback((tab = 'login') => setAuthMode(tab), []);
  const closeAuth = useCallback(() => setAuthMode(null), []);

  // Support links like "/#features" coming from other pages.
  useEffect(() => {
    if (!hash) return;
    const id = hash.slice(1);
    const t = setTimeout(() => scrollToSection(id), 60);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-white overflow-x-clip">
      <LandingNavbar onAuthClick={openAuth} />
      <main>
        <HeroSection onAuthClick={openAuth} />
        <ProblemSection />
        <FeatureGrid />
        <VoiceSpotlight onAuthClick={openAuth} />
        <ChatSpotlight />
        <GrowthSpotlight />
        <HowItWorks />
        <CommunityPreview />
        <FinalCTA onAuthClick={openAuth} />
      </main>
      <LandingFooter />

      {authMode && <AuthModal mode={authMode} onClose={closeAuth} />}
    </div>
  );
};

export default LandingPage;
