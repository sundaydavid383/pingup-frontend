import { Newspaper, PenLine } from "lucide-react";
import React from "react";
import { useNavigate } from "react-router-dom";
import "../../styles/postcard.css";

export const EmptyFeed = () => {
  const navigate = useNavigate();

  return (
    <div className="feed-empty">
      <div className="feed-empty-icon">
        <Newspaper className="w-6 h-6" strokeWidth={1.75} />
      </div>

      <h2>Your feed is empty</h2>

      <p>
        Follow people in your community or start the conversation yourself.
        Posts you and your connections share will appear here.
      </p>

      <button type="button" className="feed-btn" onClick={() => navigate("/create-post")}>
        <PenLine className="w-4 h-4" />
        Write a post
      </button>
    </div>
  );
};
