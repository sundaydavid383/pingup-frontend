const SETTINGS_SECTIONS = [
  {
    id: "account",
    title: "Account",
    summary: "Secure your login and manage your account.",
    contents: [
      { label: "Password", description: "Set or update your password. Changing it signs out other devices." },
      { label: "Email address", description: "Change the email linked to your account; a password is required to confirm." },
      { label: "Signed-in devices", description: "Review active sessions and sign out devices you no longer use." },
      { label: "Deactivate or delete", description: "Temporarily deactivate or permanently delete your account." },
    ],
  },
  {
    id: "notifications",
    title: "Alerts",
    summary: "Choose how SpringsCircle gets your attention.",
    contents: [
      { label: "This device", description: "Check push-alert permission, send a test, or turn alerts off on this device." },
      { label: "Delivery methods", description: "Control push alerts, email alerts, and in-app sounds." },
      { label: "Alert categories", description: "Choose whether to get alerts for messages, calls, comments, and connections." },
      { label: "Do Not Disturb", description: "Schedule quiet hours using your local time." },
    ],
  },
  {
    id: "privacy",
    title: "Privacy",
    summary: "Choose who can see your information and contact you.",
    contents: [
      { label: "Profile & posts", description: "Choose the audience that can see your profile and posts." },
      { label: "Stories", description: "Choose who can view your stories." },
      { label: "Messages & comments", description: "Choose who can start a chat or call you and who can comment on your posts." },
      { label: "Activity & details", description: "Control online status, last seen, read receipts, email discovery, and profile details." },
    ],
  },
  {
    id: "appearance",
    title: "Appearance",
    summary: "Personalize the app's theme and reading comfort.",
    contents: [
      { label: "Accent theme", description: "Change the app's colors and switch between light and dark themes." },
      { label: "Text size", description: "Adjust text size across the app." },
    ],
  },
  {
    id: "personal",
    title: "Personal",
    summary: "Manage profile details used to personalize your experience.",
    contents: [
      { label: "Birthday, gender & location", description: "Add or update personal details; their visibility is controlled in Privacy." },
      { label: "Download a copy", description: "Export your profile details and settings as a PDF." },
    ],
  },
  {
    id: "content",
    title: "Interests",
    summary: "Choose interests to improve people and post suggestions.",
    contents: [
      { label: "Interest choices", description: "Select the topics that reflect your interests to shape recommendations." },
    ],
  },
  {
    id: "help",
    title: "Help",
    summary: "Get support, read community guidance, or learn about SpringsCircle.",
    contents: [
      { label: "Chat with support", description: "Ask SpringsCircle Support a question or report a problem." },
      { label: "Community guidelines", description: "Read the expectations for keeping the community safe." },
      { label: "About SpringsCircle", description: "Learn about the app and check for updates." },
    ],
  },
];

const PAGE_GUIDES = [
  {
    id: "home",
    title: "Home feed",
    summary: "Catch up with stories, posts, and updates from your SpringsCircle community.",
    contents: [
      { label: "Stories", description: "View short-lived updates shared by people in your circle." },
      { label: "Feed posts", description: "Read and interact with community posts as you scroll." },
      { label: "Create post", description: "Share a thought, scripture, photo, video, or audio with your chosen audience." },
      { label: "Post actions", description: "Use the actions on a post to react, comment, or share it." },
    ],
  },
  {
    id: "discover",
    title: "Discover",
    summary: "Find people in the community and explore suggestions.",
    contents: [
      { label: "Search", description: "Find people by name, username, bio, or email." },
      { label: "Suggested for you", description: "Browse people suggested using shared connections and interests." },
      { label: "Connect", description: "Open a profile or send a connection request." },
    ],
  },
  {
    id: "connections",
    title: "Connections",
    summary: "Manage the people in your network and connection requests.",
    contents: [
      { label: "Connection lists", description: "Switch between your connections and requests." },
      { label: "Search", description: "Find a person within the selected list." },
      { label: "Request actions", description: "Review incoming requests and accept or manage them." },
    ],
  },
  {
    id: "messages",
    title: "Messages",
    summary: "Find conversations, message people, and manage group chats.",
    contents: [
      { label: "Chats & Groups", description: "Switch between one-to-one conversations and group conversations." },
      { label: "Search", description: "Find a person or group by name." },
      { label: "Conversation", description: "Open a conversation to send messages, voice notes, or start a call." },
      { label: "New group", description: "Create a group for a fellowship, team, or family." },
    ],
  },
  {
    id: "chat",
    title: "Conversation",
    summary: "Talk privately with another member.",
    contents: [
      { label: "Message composer", description: "Write and send a message; attach media or record a voice message." },
      { label: "Call buttons", description: "Start a voice or video call with this person." },
      { label: "More options", description: "Open additional conversation actions." },
    ],
  },
  {
    id: "notifications",
    title: "Notifications",
    summary: "Review updates and activity from your community.",
    contents: [
      { label: "Categories", description: "Browse notifications grouped by their type." },
      { label: "Unread updates", description: "Identify new activity and mark notifications as handled." },
    ],
  },
  {
    id: "profile",
    title: "Profile",
    summary: "View a member's profile, posts, and shared details.",
    contents: [
      { label: "Profile header", description: "See the member's profile information and connection options." },
      { label: "Posts", description: "Browse posts shared by this member." },
      { label: "About, media & connections", description: "Switch profile sections to see available details, media, or connections." },
      { label: "Privacy & safety", description: "Use the profile actions to manage blocking or other available controls." },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    summary: "Manage your account, alerts, privacy, appearance, personal details, interests, and help.",
    contents: [],
  },
  {
    id: "create-post",
    title: "Create post",
    summary: "Compose a post and decide who can see it before publishing.",
    contents: [
      { label: "Audience", description: "Choose Public, Friends, Only me, or Unlisted to set who can see the post." },
      { label: "Post text", description: "Write a thought, verse, or message for your community." },
      { label: "Media tools", description: "Add images, video, audio, record audio, or include a YouTube video." },
      { label: "Publish", description: "Review your audience and content, then publish the post." },
    ],
  },
  {
    id: "post",
    title: "Post",
    summary: "Open one post to read it and join the conversation.",
    contents: [
      { label: "Post details", description: "Read the post and see who shared it." },
      { label: "Post actions", description: "Use the available actions to react, comment, or share." },
    ],
  },
  {
    id: "group",
    title: "Group conversation",
    summary: "Chat with group members and join the group's voice or video meeting.",
    contents: [
      { label: "Group messages", description: "Read and send messages to everyone in the group." },
      { label: "Meeting", description: "Join an active group voice or video meeting when available." },
      { label: "Back", description: "Return to the previous page or your group list." },
    ],
  },
  {
    id: "group-invite",
    title: "Group invitation",
    summary: "Review an invitation and choose whether to join the group.",
    contents: [
      { label: "Group details", description: "Check the group name and member count before joining." },
      { label: "Join group", description: "Accept the invitation and open the group conversation." },
    ],
  },
  {
    id: "bible",
    title: "Bible",
    summary: "Read the King James Version, navigate chapters, and search scripture.",
    contents: [
      { label: "Book & chapter", description: "Choose a Bible book and chapter to read." },
      { label: "Search", description: "Find a word, phrase, or book in the Bible." },
      { label: "Reading controls", description: "Adjust text size or theme and move to another chapter." },
    ],
  },
  {
    id: "scriptures",
    title: "Voice Bible",
    summary: "Find scripture by speaking a phrase or typing a reference.",
    contents: [
      { label: "Search scripture", description: "Speak or type a verse, reference, or phrase to find matching scripture." },
      { label: "Example searches", description: "Choose a suggested phrase to see how scripture search works." },
      { label: "Reading controls", description: "Use voice commands or controls to move between results and chapters." },
    ],
  },
  {
    id: "community",
    title: "Community",
    summary: "Learn what SpringsCircle offers and how members can participate.",
    contents: [
      { label: "Community features", description: "Explore the people, scripture, and accountability tools available in the app." },
      { label: "Community guidelines", description: "Review the expectations for keeping the community safe and respectful." },
    ],
  },
  {
    id: "about",
    title: "About SpringsCircle",
    summary: "Learn about the app's mission and the tools built for its community.",
    contents: [
      { label: "Our mission", description: "Read about the purpose and values behind SpringsCircle." },
      { label: "Get started", description: "Use the page links to explore the community or create an account." },
    ],
  },
  {
    id: "portfolio",
    title: "Portfolio",
    summary: "View the developer's work, skills, projects, and contact links.",
    contents: [
      { label: "Projects", description: "Browse selected projects and open their details." },
      { label: "Skills & focus", description: "Review the developer's experience and current areas of work." },
      { label: "Get in touch", description: "Use the contact and social links to connect with the developer." },
    ],
  },
  {
    id: "landing",
    title: "Welcome to SpringsCircle",
    summary: "Explore the community and sign in or create an account to get started.",
    contents: [
      { label: "Explore", description: "Learn about SpringsCircle, its community, and its purpose." },
      { label: "Sign in or join", description: "Use the account actions to sign in or create your account." },
    ],
  },
  {
    id: "auth",
    title: "Account access",
    summary: "Sign in to your account or create one to use SpringsCircle.",
    contents: [
      { label: "Sign in", description: "Enter your account credentials to continue." },
      { label: "Create an account", description: "Register a new SpringsCircle account." },
      { label: "Password help", description: "Use the available password recovery option if you cannot sign in." },
    ],
  },
  {
    id: "admin-overview",
    title: "Admin overview",
    summary: "Monitor membership, activity, and moderation status across the community.",
    contents: [
      { label: "Community stats", description: "Review member, post, online, and call activity." },
      { label: "Review queues", description: "Open flagged posts or reports that need attention." },
      { label: "Activity charts", description: "Compare recent member and post activity over time." },
    ],
  },
  {
    id: "admin-members",
    title: "Admin members",
    summary: "Find members and manage account access.",
    contents: [
      { label: "Search & filters", description: "Find members by name, username, or email, then filter by role or status." },
      { label: "Member details", description: "Open a member's profile and review their account information." },
      { label: "Account actions", description: "Use the available controls to suspend, sign out, or remove an account." },
    ],
  },
  {
    id: "admin-posts",
    title: "Admin posts",
    summary: "Review posts across the community and manage reported or blocked content.",
    contents: [
      { label: "Search & sort", description: "Find posts by text and change their sort order." },
      { label: "Content lists", description: "Switch between all posts and relevant flagged, blocked, or removed content." },
      { label: "Moderation actions", description: "Block a post to hide it, or remove it permanently when appropriate." },
    ],
  },
  {
    id: "admin-flagged",
    title: "Flagged posts",
    summary: "Review posts reported by members and decide whether to keep or remove them.",
    contents: [
      { label: "Reported posts", description: "Read the post and the report context before taking action." },
      { label: "Moderation decision", description: "Keep the post or remove it to clear it from the review queue." },
    ],
  },
  {
    id: "admin-reports",
    title: "Admin reports",
    summary: "Review reports members submitted about people or posts.",
    contents: [
      { label: "Report type", description: "Filter reports by the type of issue." },
      { label: "Review & resolve", description: "Open a report, review the details, and take an appropriate action." },
    ],
  },
  {
    id: "admin-locations",
    title: "Location blocks",
    summary: "Manage location-based access blocks and review location activity.",
    contents: [
      { label: "Add a block", description: "Create a country or city block, choose its duration, and optionally explain why." },
      { label: "Where members are", description: "Review aggregated country and city activity." },
      { label: "Active and past blocks", description: "Review block status and remove an active block when needed." },
    ],
  },
  {
    id: "admin-announcements",
    title: "Announcements",
    summary: "Send an announcement to a selected audience.",
    contents: [
      { label: "Audience", description: "Choose who should receive the announcement." },
      { label: "Message & destination", description: "Write the announcement and optionally choose an in-app page to open." },
      { label: "Delivery", description: "Choose whether to send it through the notification bell, push alerts, or both." },
      { label: "Sent announcements", description: "Review announcements that have already been sent." },
    ],
  },
  {
    id: "admin-direct-notice",
    title: "Direct notice",
    summary: "Send a private message from the SpringsCircle team to one member.",
    contents: [
      { label: "Choose a member", description: "Find the member who should receive the notice." },
      { label: "Compose & send", description: "Write the notice and send it directly to the selected member." },
      { label: "Recently sent", description: "Review notices sent from this page." },
    ],
  },
  {
    id: "admin-audit",
    title: "Audit log",
    summary: "Review actions that have been taken in the admin console.",
    contents: [
      { label: "Recorded actions", description: "Check the action details and time to understand recent console activity." },
    ],
  },
  {
    id: "admin-settings",
    title: "System settings",
    summary: "Check system health, service delivery, and admin access.",
    contents: [
      { label: "Live", description: "Review current system activity and service status." },
      { label: "Delivery", description: "Check the status of important delivery services." },
      { label: "Your access", description: "Review the access level associated with your admin account." },
    ],
  },
];

const SETTINGS_BY_ID = new Map(SETTINGS_SECTIONS.map((section) => [section.id, section]));
const DIRECTORY = PAGE_GUIDES.map(({ title, summary }) => ({ title, summary }));

export function getPageGuideById(id) {
  return PAGE_GUIDES.find((guide) => guide.id === id) || null;
}

export function resolvePageGuide(pathname, search = "") {
  const path = pathname.replace(/\/+$/, "") || "/";

  if (path === "/settings") {
    const sectionId = new URLSearchParams(search).get("tab") || "account";
    const section = SETTINGS_BY_ID.get(sectionId) || SETTINGS_SECTIONS[0];
    return {
      id: `settings-${section.id}`,
      title: `Settings · ${section.title}`,
      summary: section.summary,
      contents: [
        { label: "Settings sections", description: "Use the menu to switch between account, alerts, privacy, appearance, personal details, interests, and help." },
        ...section.contents,
      ],
      settingsSections: SETTINGS_SECTIONS,
    };
  }
  if (path === "/") return PAGE_GUIDES.find(({ id }) => id === "home");
  if (path === "/community") return PAGE_GUIDES.find(({ id }) => id === "community");
  if (path === "/about") return PAGE_GUIDES.find(({ id }) => id === "about");
  if (path === "/portfolio") return PAGE_GUIDES.find(({ id }) => id === "portfolio");
  if (path === "/auth") return PAGE_GUIDES.find(({ id }) => id === "auth");
  if (path === "/discover" || path === "/connections" || path === "/messages" ||
      path === "/notification" || path === "/scriptures" || path === "/create-post" ||
      path === "/bible" || path.startsWith("/bible/")) {
    const id = path.startsWith("/bible") ? "bible" : path.slice(1) === "notification" ? "notifications" : path.slice(1);
    return PAGE_GUIDES.find((guide) => guide.id === id);
  }
  if (path === "/profile" || path.startsWith("/profile/")) return PAGE_GUIDES.find(({ id }) => id === "profile");
  if (path.startsWith("/chatbox/")) return PAGE_GUIDES.find(({ id }) => id === "chat");
  if (path.startsWith("/post/")) return PAGE_GUIDES.find(({ id }) => id === "post");
  if (path.startsWith("/groups/join/")) return PAGE_GUIDES.find(({ id }) => id === "group-invite");
  if (path.startsWith("/groups/")) return PAGE_GUIDES.find(({ id }) => id === "group");
  const adminGuideId = {
    "/admin": "admin-overview",
    "/admin/members": "admin-members",
    "/admin/posts": "admin-posts",
    "/admin/flagged": "admin-flagged",
    "/admin/reports": "admin-reports",
    "/admin/locations": "admin-locations",
    "/admin/announcements": "admin-announcements",
    "/admin/notifications": "admin-direct-notice",
    "/admin/audit": "admin-audit",
    "/admin/settings": "admin-settings",
  }[path];
  if (adminGuideId) return PAGE_GUIDES.find(({ id }) => id === adminGuideId);
  return null;
}

export function getSupportPageContext(guide) {
  return {
    current: guide ? {
      title: guide.title,
      summary: guide.summary,
      contents: guide.contents,
    } : null,
    directory: DIRECTORY,
    settingsSections: SETTINGS_SECTIONS,
  };
}
