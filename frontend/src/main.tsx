import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { WalletProvider } from "./components/WalletProvider";

// The app uses hash routes (/#/play). Send a plain path like /play to its hash route instead of the home page.
if (location.pathname !== "/" && !location.hash) location.replace(`/#${location.pathname}${location.search}`);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <App />
    </WalletProvider>
  </StrictMode>,
);
