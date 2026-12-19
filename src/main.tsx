import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/global.css";
import { ensureServiceWorker } from "./lib/sw";
import { installNativeRgssBridge } from "./lib/native-rgss";
import { useApp } from "./state/store";

async function boot() {
  installNativeRgssBridge();
  const swReady = await ensureServiceWorker();
  const { init } = useApp.getState();
  await init();
  useApp.setState({ swReady });
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

boot();
