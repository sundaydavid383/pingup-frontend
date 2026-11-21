import { Image as ImageIcon, Video, Mic } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import ProfileAvatar from "./ProfileAvatar";
import "../../styles/postcard.css";

const CreatePostTrigger = () => {
  const navigate = useNavigate();
  const { user } = useAuth() || {};

  return (
    <button
      type="button"
      onClick={() => navigate("/create-post")}
      className="feed-composer"
      aria-label="Create a post"
    >
      <ProfileAvatar
        user={{
          name: user?.full_name || user?.name || "You",
          profilePicUrl: user?.profilePicUrl,
          profilePicBackground: user?.profilePicBackground,
        }}
        size={42}
      />

      <span className="feed-composer-field">Share an update…</span>

      <span className="feed-composer-tools" aria-hidden="true">
        <span className="feed-composer-tool"><ImageIcon /></span>
        <span className="feed-composer-tool"><Video /></span>
        <span className="feed-composer-tool"><Mic /></span>
      </span>
    </button>
  );
};

export default CreatePostTrigger;
