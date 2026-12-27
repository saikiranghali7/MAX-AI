import "./globals.css";

import { Toaster } from "react-hot-toast";
import { APP } from "@/constants/app";
import { UIProvider } from "@/context/UIContext";
import { ChatProvider } from "@/context/ChatContext";

export const metadata = {
  title: `${APP.NAME} — Autonomous Personal AI Assistant`,
  description: APP.DESCRIPTION,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <UIProvider>
          <ChatProvider>
            {children}
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: "#141A29",
                  color: "#F8FAFC",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: "14px",
                  fontSize: "13px",
                },
              }}
            />
          </ChatProvider>
        </UIProvider>
      </body>
    </html>
  );
}
