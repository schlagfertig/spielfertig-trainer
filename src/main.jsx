import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./fonts/fonts.css";
import "./styles.css";
import "./styles-dial.css";
import "./styles-glass.css";
import "./styles-liquid.css";
import "./styles-top.css";
import "./styles-home.css";
import "./styles-touch.css";
import "./styles-pointer.css";
import "./styles-explorer.css";
import "./lib/enableAltStick.js";
import { initNative } from "./lib/native.js";
import { installNoBounce } from "./lib/noBounce.js";
import { installPointerMode } from "./lib/pointerMode.js";
import { installMacClass } from "./lib/platform.js";
import { initLabs } from "./lib/labs.js";

initLabs();
initNative();
installNoBounce();
installPointerMode();
installMacClass();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
