// IntroModal.jsx
import React, { useState } from "react";
import "../../styles/intromodal.css"; // We'll put CSS here
import TypingText from "../../component/shared/TypingText";

const prompts = [
  "Welcome to the Scripture Assistant! I help you find and listen to verses from the King James Version (KJV) of the Bible.",
  "Tap the mic and speak, or type in the box. Say the words you remember — even a fragment like “for God so loved the world” — and I'll find the verse.",
  "You can also ask for a reference: “John 3:16”, “Psalm 23”, “Luke 8 from 4 to 6” or “Matthew 5 vs 8 to 9”. Spoken numbers and small misspellings are fine.",
  "Once you're on a verse, say “next”, “previous”, “next chapter”, “verse 5” or “vs 4 to 6” to move around.",
  "Tap the mic once and just talk — I keep listening, find the verse, read it aloud, then listen again. No need to keep tapping.",
  "When you're finished, say “stop” or “thank you” and I'll switch the mic off. I also switch off after a quiet moment, or if you leave the page.",
];

export default function IntroModal({ onComplete }) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("next"); // track animation direction

  const handleNext = () => {
    setDirection("next");
    if (step < prompts.length - 1) {
      setStep(step + 1);
    } else {
      onComplete();
    }
  };

  const handlePrev = () => {
    setDirection("prev");
    if (step > 0) {
      setStep(step - 1);
    }
  };

  const textstyle={
    color:"rgba(39, 39, 39, 1)",
    fontSize: ".9rem",
    marginLeft: "1rem"
}

  return (
    <div className="modal-overlay voice-bible-intro">
      <div className="modal-container">
        <div className={`modal-content slide-${direction}`} key={step}>
<div className="flex items-start gap-3">
  <span className="modal-dot"></span>

  <TypingText
    text={prompts[step]}
    speed={30}
    style={textstyle}
  />
</div>


            <div className="modal-buttons">
            {step > 0 && (
              <button className="btn" onClick={handlePrev}>
                Previous
              </button>
            )}
            <button className="btn" onClick={handleNext}>
              {step < prompts.length - 1 ? "Next" : "Got it!"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
