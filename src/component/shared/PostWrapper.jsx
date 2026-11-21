import { useRef, useEffect, useState } from "react";
import useInView from "../../hooks/useInView";
import { trackImpression } from "../../utils/impressions";

const PostWrapper = ({ children, index, post, onOpenPost, onOpenMedia }) => {
  const [ref, inView] = useInView();
  const [animate, setAnimate] = useState(false);

  const hasMedia =
    (Array.isArray(post.attachments) && post.attachments.length > 0) ||
    (Array.isArray(post.video_urls) && post.video_urls.length > 0);

  useEffect(() => {
    if (inView) setAnimate(true);
  }, [inView]);

  // Tell the feed ranker this post was seen (and for how long).
  useEffect(() => trackImpression(ref.current, post?._id), [post?._id]);

  const handleClick = (target, mediaIndex = 0) => {
    if (target === "header") onOpenPost(index);
    if (target === "image" && hasMedia) onOpenMedia(mediaIndex);
  };

  return (
    <div
      ref={ref}
      className={`transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
        animate ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
      }`}
    >
      {children({ handleClick })}
    </div>
  );
};


export default PostWrapper;
