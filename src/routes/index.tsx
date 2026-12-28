import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

const DEFAULT_LOGO = "https://i.ibb.co.com/BKcrVVYG/Gemini-Generated-Image-d60f713272b28a9c.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "simple brow" },
      { name: "description", content: "Simple lightweight web and image search interface." },
      { property: "og:title", content: "simple brow" },
      { property: "og:description", content: "Simple lightweight web and image search interface." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { id: "app-favicon", rel: "icon", href: DEFAULT_LOGO },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=block,featured_seasonal_and_gifts,lock",
      },
      { rel: "stylesheet", href: "/simple-brow.css" },
    ],
  }),
  component: Index,
});

// The page is drawn by the original simple brow script into #atas and #halaman.
function Index() {
  useEffect(() => {
    void import("@/legacy/simple-brow").then((m) => m.startSimpleBrow());
  }, []);

  return (
    <>
      <div id="atas" suppressHydrationWarning />
      <div id="halaman" suppressHydrationWarning />
      <noscript>enable javascript to run simple brow.</noscript>
    </>
  );
}
