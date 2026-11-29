import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { GlassDock } from "./components/GlassDock";
import "./styles/tokens.css";
import "./styles/global.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <GlassDock />
  </StrictMode>,
);
