import { jsPDF } from "jspdf";

const COLORS = {
  navy: [15, 31, 82],
  blue: [47, 91, 216],
  ink: [30, 41, 59],
  muted: [100, 116, 139],
  border: [222, 230, 243],
  white: [255, 255, 255],
  gold: [223, 190, 61],
};

const SECTION_LABELS = {
  notificationSettings: "Notifications",
  privacySettings: "Privacy",
  themePreferences: "Appearance",
};

const FIELD_LABELS = {
  dob: "Date of birth",
  username: "Username",
  email: "Email address",
  bio: "About me",
  dndEnabled: "Do Not Disturb",
  dndFrom: "Quiet hours start",
  dndUntil: "Quiet hours end",
  syncedAt: "Last synced",
};

const ENUM_FIELDS = new Set([
  "gender",
  "theme",
  "fontSize",
  "language",
  "profileVisibility",
  "storyVisibility",
  "whoCanComment",
  "whoCanMessage",
]);

const readable = (value, key) => {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (Array.isArray(value)) return value.length ? value.map((item) => readable(item)).join(", ") : "None selected";
  if (typeof value === "object") return "Not provided";
  if (key === "dob" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    }
  }
  const text = String(value);
  return ENUM_FIELDS.has(key)
    ? text.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : text;
};

const labelFor = (key) =>
  FIELD_LABELS[key] ||
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function entriesFrom(value) {
  return Object.entries(value || {})
    .filter(([, item]) => item === null || ["string", "number", "boolean"].includes(typeof item) || Array.isArray(item))
    .map(([key, item]) => ({
      label: labelFor(key),
      value: readable(item, key),
      fullWidth: ["bio", "interests"].includes(key),
    }));
}

export function downloadUserDataPdf(payload, username = "me") {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  pdf.setProperties({
    title: "SpringsCircle personal data export",
    subject: "Profile details and account preferences",
    author: "SpringsCircle",
  });

  const drawPageHeader = () => {
    pdf.setFillColor(...COLORS.blue);
    pdf.rect(0, 0, pageWidth, 3, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(...COLORS.navy);
    pdf.text("SPRINGSCIRCLE", margin, 15);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...COLORS.muted);
    pdf.text("PERSONAL DATA EXPORT", pageWidth - margin, 15, { align: "right" });
    y = 24;
  };

  const addPage = () => {
    pdf.addPage();
    drawPageHeader();
  };

  const ensureSpace = (height) => {
    if (y + height > pageHeight - 22) addPage();
  };

  const measureCard = (entry, width) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    const lines = pdf.splitTextToSize(entry.value, width - 16);
    return Math.max(22, 16 + lines.length * 4.5);
  };

  const drawCard = (entry, x, top, width, height) => {
    pdf.setFillColor(...COLORS.white);
    pdf.setDrawColor(...COLORS.border);
    pdf.roundedRect(x, top, width, height, 2.5, 2.5, "FD");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(...COLORS.muted);
    pdf.text(entry.label.toUpperCase(), x + 8, top + 7);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.setTextColor(...COLORS.ink);
    pdf.text(pdf.splitTextToSize(entry.value, width - 16), x + 8, top + 15);
  };

  const drawSection = (title, entries) => {
    ensureSpace(16);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.setTextColor(...COLORS.navy);
    pdf.text(title, margin, y + 5);
    pdf.setDrawColor(...COLORS.blue);
    pdf.setLineWidth(0.5);
    pdf.line(margin, y + 9, pageWidth - margin, y + 9);
    y += 14;

    const sectionEntries = entries.length ? entries : [{ label: "Details", value: "No details provided" }];
    const gap = 5;
    const columnWidth = (contentWidth - gap) / 2;
    let index = 0;

    while (index < sectionEntries.length) {
      const current = sectionEntries[index];
      if (current.fullWidth) {
        const height = measureCard(current, contentWidth);
        ensureSpace(height + gap);
        drawCard(current, margin, y, contentWidth, height);
        y += height + gap;
        index += 1;
        continue;
      }

      const next = sectionEntries[index + 1];
      const pair = next && !next.fullWidth ? [current, next] : [current];
      const height = Math.max(...pair.map((entry) => measureCard(entry, pair.length === 1 ? contentWidth : columnWidth)));
      ensureSpace(height + gap);
      pair.forEach((entry, pairIndex) => {
        const width = pair.length === 1 ? contentWidth : columnWidth;
        drawCard(entry, margin + pairIndex * (columnWidth + gap), y, width, height);
      });
      y += height + gap;
      index += pair.length;
    }
    y += 3;
  };

  pdf.setFillColor(...COLORS.navy);
  pdf.rect(0, 0, pageWidth, 68, "F");
  pdf.setFillColor(...COLORS.blue);
  pdf.rect(0, 66, pageWidth, 2, "F");
  pdf.setFillColor(30, 58, 130);
  pdf.circle(pageWidth - 8, 8, 34, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...COLORS.gold);
  pdf.text("SPRINGSCIRCLE", margin, 17);
  pdf.setFontSize(23);
  pdf.setTextColor(...COLORS.white);
  pdf.text("Your data, in one place.", margin, 34);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(222, 230, 245);
  pdf.text("A private copy of your profile and preferences", margin, 43);
  pdf.setFontSize(8);
  pdf.setTextColor(190, 204, 232);
  pdf.text(`Prepared for ${payload.profile?.name || "you"}  ·  ${new Date(payload.exportedAt || Date.now()).toLocaleDateString()}`, margin, 56);
  y = 80;

  const profile = payload.profile || {};
  drawSection("Profile", entriesFrom({
    name: profile.name,
    username: profile.username,
    email: profile.email,
    bio: profile.bio,
    dob: profile.dob,
    gender: profile.gender,
    location: profile.location,
    interests: profile.interests,
  }));

  Object.entries(payload.settings || {}).forEach(([key, settings]) => {
    if (settings && typeof settings === "object" && !Array.isArray(settings)) {
      drawSection(SECTION_LABELS[key] || labelFor(key), entriesFrom(settings));
    }
  });

  const pageCount = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.3);
    pdf.line(margin, pageHeight - 15, pageWidth - margin, pageHeight - 15);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...COLORS.muted);
    pdf.text("Private account export", margin, pageHeight - 9);
    pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: "right" });
  }

  const safeUsername = String(username || "me").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "me";
  const date = new Date().toISOString().slice(0, 10);
  pdf.save(`springscircle-${safeUsername}-${date}.pdf`);
}
