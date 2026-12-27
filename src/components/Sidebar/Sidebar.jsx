"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  FiActivity,
  FiCheck,
  FiClock,
  FiCpu,
  FiEdit2,
  FiHome,
  FiLayers,
  FiMessageSquare,
  FiMic,
  FiPlus,
  FiSearch,
  FiSettings,
  FiSmartphone,
  FiTrash2,
  FiUser,
  FiX,
  FiZap,
} from "react-icons/fi";

import { useUI } from "@/context/UIContext";
import { useChat } from "@/context/ChatContext";

const NAV_ITEMS = [
  { href: "/", label: "Home & Chat", icon: FiHome },
  { href: "/tasks", label: "Task History", icon: FiClock },
  { href: "/automations", label: "Automation Center", icon: FiZap },
  { href: "/devices", label: "Connected Devices", icon: FiSmartphone },
  { href: "/voice", label: "Voice Studio", icon: FiMic },
  { href: "/monitor", label: "System Monitor", icon: FiActivity },
  { href: "/integrations", label: "Integrations", icon: FiLayers },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebarOpen, devicesCount } = useUI();

  const {
    conversations,
    currentChatId,
    newChat,
    switchChat,
    renameChat,
    deleteChat,
  } = useChat();

  const [search, setSearch] = useState("");
  const [selectedChat, setSelectedChat] = useState(null);
  const [editingChat, setEditingChat] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const filteredChats = conversations.filter((chat) =>
    (chat.title || "New Chat").toLowerCase().includes(search.toLowerCase())
  );

  const handleNewChat = () => {
    newChat();
    setSelectedChat(null);
    if (pathname !== "/") router.push("/");
  };

  const handleSelectChat = (chatId) => {
    switchChat(chatId);
    setSelectedChat(null);
    if (pathname !== "/") router.push("/");
  };

  const startRename = (chat) => {
    setEditingChat(chat.id);
    setEditTitle(chat.title || "New Chat");
    setSelectedChat(null);
  };

  const saveRename = () => {
    if (!editingChat) return;
    if (editTitle.trim()) renameChat(editingChat, editTitle.trim());
    setEditingChat(null);
    setEditTitle("");
  };

  return (
    <motion.aside
      animate={{ width: sidebarOpen ? 288 : 0 }}
      transition={{ duration: 0.22 }}
      className="h-full shrink-0 overflow-hidden border-r"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="flex h-full w-[288px] flex-col">
        {/* New Chat Button */}
        <div className="p-3.5 pb-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:from-blue-500 hover:to-cyan-500 transition"
          >
            <FiPlus size={17} />
            New Conversation
          </button>
        </div>

        {/* Workspace Navigation */}
        <nav className="px-2.5 py-1.5 space-y-0.5 border-b" style={{ borderColor: "var(--border)" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                  active
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={15} />
                  {item.label}
                </span>
                {item.href === "/devices" && devicesCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-emerald-500/20 text-emerald-400 font-semibold">
                    {devicesCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Search Chats */}
        <div className="px-3 pt-3">
          <div className="flex items-center rounded-xl bg-white/5 border border-white/10 px-3 py-1.5">
            <FiSearch className="mr-2 text-slate-400" size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              className="w-full bg-transparent text-xs outline-none placeholder:text-slate-500"
              style={{ color: "var(--text)" }}
            />
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="mt-3 flex-1 overflow-y-auto px-2.5">
          <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Conversations
          </div>

          {filteredChats.map((chat) => {
            const active = chat.id === currentChatId && pathname === "/";
            const editing = chat.id === editingChat;
            const confirmingDelete = confirmDeleteId === chat.id;

            return (
              <div
                key={chat.id}
                className={`relative mb-1 rounded-xl transition ${
                  active ? "bg-white/10 border border-white/10" : "hover:bg-white/5"
                }`}
              >
                {editing ? (
                  <div className="flex items-center gap-1 p-1.5">
                    <input
                      autoFocus
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRename();
                        if (e.key === "Escape") setEditingChat(null);
                      }}
                      className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1.5 text-xs outline-none border border-blue-500/40"
                      style={{ color: "var(--text)" }}
                    />
                    <button
                      type="button"
                      onClick={saveRename}
                      className="rounded-md p-1.5 text-emerald-400 hover:bg-white/10"
                    >
                      <FiCheck size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingChat(null)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-white/10"
                    >
                      <FiX size={14} />
                    </button>
                  </div>
                ) : confirmingDelete ? (
                  <div className="flex items-center justify-between gap-2 p-2 text-xs">
                    <span className="text-red-400 font-medium truncate">Delete chat?</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          deleteChat(chat.id);
                          setConfirmDeleteId(null);
                          setSelectedChat(null);
                        }}
                        className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-semibold"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded bg-white/10 text-slate-300 text-[11px]"
                      >
                        No
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => handleSelectChat(chat.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left"
                    >
                      <FiMessageSquare size={14} className="shrink-0 text-slate-400" />
                      <span className="truncate text-xs font-medium" style={{ color: "var(--text)" }}>
                        {chat.title || "New Chat"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSelectedChat(selectedChat === chat.id ? null : chat.id)
                      }
                      className="mr-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                      title="Chat options"
                    >
                      <span className="text-base leading-none">⋮</span>
                    </button>
                  </div>
                )}

                {selectedChat === chat.id && !editing && (
                  <div className="absolute right-2 top-9 z-50 w-36 overflow-hidden rounded-xl border border-white/10 bg-[#141A29] shadow-2xl">
                    <button
                      type="button"
                      onClick={() => startRename(chat)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
                    >
                      <FiEdit2 size={13} />
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(chat.id);
                        setSelectedChat(null);
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-red-400 hover:bg-white/10"
                    >
                      <FiTrash2 size={13} />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer Links */}
        <div className="border-t p-2.5 space-y-1" style={{ borderColor: "var(--border)" }}>
          <Link
            href="/settings"
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              pathname === "/settings"
                ? "bg-blue-600/20 text-blue-400"
                : "text-slate-300 hover:bg-white/5"
            }`}
          >
            <FiSettings size={15} />
            Settings & Memory
          </Link>
          <Link
            href="/profile"
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              pathname === "/profile"
                ? "bg-blue-600/20 text-blue-400"
                : "text-slate-300 hover:bg-white/5"
            }`}
          >
            <FiUser size={15} />
            User Profile
          </Link>
        </div>
      </div>
    </motion.aside>
  );
}
