import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import App from "./App.tsx";
import { AuthProvider } from "./auth/AuthProvider.tsx";
import { queryClient } from "./lib/queryClient.ts";
import { ToastProvider } from "./components/ui/Toast.tsx";
import { UploadProgressPanel } from "./features/files/uploadProgress.tsx";
import { AppSplash } from "./components/brand/Splash.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <App />
          <UploadProgressPanel />
          <AppSplash />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
