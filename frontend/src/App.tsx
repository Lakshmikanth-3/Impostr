import { HashRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { useEffect, type ReactNode } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import { Play } from "./pages/Play";
import { RoomPage } from "./pages/Room";
import { PartyRoomPage } from "./pages/PartyRoom";
import { Faq, HowToPlay, Privacy } from "./pages/Info";
import { Leaderboard, Profile, WalletPage } from "./pages/Stats";
import { Demo } from "./pages/Demo";

/** One boundary per path: changing page clears an error, and changing room starts that room fresh. */
function PageBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary key={useLocation().pathname}>{children}</ErrorBoundary>;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <ScrollTop />
      <Layout>
        <PageBoundary><Routes>
          <Route path="/" element={<Home />} />
          <Route path="/play" element={<Play />} />
          <Route path="/room/:id" element={<RoomPage />} />
          <Route path="/party/:id" element={<PartyRoomPage />} />
          <Route path="/how-to-play" element={<HowToPlay />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="*" element={<div className="wrap stack" style={{ padding: "64px 24px", minHeight: "50vh", alignItems: "flex-start" }}><h1 style={{ fontSize: 44 }}>PAGE NOT FOUND</h1><span>That page doesn't exist.</span><Link className="btn" to="/">Back to home</Link></div>} />
        </Routes></PageBoundary>
      </Layout>
    </HashRouter>
  );
}
