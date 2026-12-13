"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquarePlus, Paperclip, Send, X } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { FormModal } from "@/components/ui/FormModal";
import { CloudImage } from "@/components/ui/CloudImage";
import { formatTenantDateTime } from "@/lib/timezone";

interface ChatThreadRow {
  id: string;
  title: string | null;
  category: string | null;
  is_categorized: boolean;
  last_message_at: string;
  course: { course_name: string } | null;
  batch: { batch_name: string } | null;
  participants: Array<{
    user: { id: string; full_name: string; email: string };
  }>;
  messages: Array<{
    id: string;
    message: string;
    sent_at: string;
    sender: { full_name: string };
  }>;
}

interface ChatMessageItem {
  id: string;
  message: string;
  attachment_url?: string | null;
  sent_at: string;
  sender: { id: string; full_name: string; avatar: string | null };
}

interface ContactUser {
  id: string;
  full_name: string;
  email: string;
  user_roles: Array<{ role: { name: string; portal_type: string } }>;
}

export function ChatWorkspace() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [tab, setTab] = useState<"all" | "categorized" | "uncategorized">("all");
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [draftMsg, setDraftMsg] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    title: "",
    is_categorized: false,
    category: "COURSE",
    participant_user_ids: [] as string[],
    initial_message: "",
  });

  const { data: threadsRes } = useQuery({
    queryKey: ["chat", tenant, "threads", tab],
    queryFn: () => {
      const qs = buildQueryString({
        categorized:
          tab === "categorized"
            ? "true"
            : tab === "uncategorized"
            ? "false"
            : undefined,
      });
      return apiRequest<ChatThreadRow[]>(`/api/tenant/${tenant}/chat${qs}`);
    },
    refetchInterval: 6000,
  });

  const { data: contactsRes } = useQuery({
    queryKey: ["chat", tenant, "contacts"],
    queryFn: () =>
      apiRequest<ContactUser[]>(`/api/tenant/${tenant}/chat/contacts`),
  });

  const { data: messagesRes } = useQuery({
    queryKey: ["chat", tenant, "messages", activeThreadId],
    enabled: !!activeThreadId,
    queryFn: () =>
      apiRequest<{ thread: ChatThreadRow; messages: ChatMessageItem[] }>(
        `/api/tenant/${tenant}/chat/${activeThreadId}/messages`
      ),
    refetchInterval: 4000,
  });

  const createThreadMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ id: string }>(`/api/tenant/${tenant}/chat`, {
        method: "POST",
        body: JSON.stringify(newForm),
      }),
    onSuccess: async (res) => {
      toast({ title: "Conversation started", variant: "success" });
      setNewOpen(false);
      setActiveThreadId(res.data.id);
      await queryClient.invalidateQueries({ queryKey: ["chat", tenant, "threads"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not start chat",
        variant: "error",
      });
    },
  });

  const sendMsgMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/chat/${activeThreadId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          message: draftMsg.trim() || "Attachment",
          attachment_url: attachmentName || null,
        }),
      }),
    onSuccess: async () => {
      setDraftMsg("");
      setAttachmentName("");
      await queryClient.invalidateQueries({
        queryKey: ["chat", tenant, "messages", activeThreadId],
      });
      await queryClient.invalidateQueries({ queryKey: ["chat", tenant, "threads"] });
    },
  });

  async function handleAttachFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttach(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "chat");
      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Upload failed");
      }
      setAttachmentName(json.data.stored_name || json.data.public_id);
      toast({ title: "Attachment uploaded to Cloudinary", variant: "success" });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload file",
        variant: "error",
      });
    } finally {
      setUploadingAttach(false);
      e.target.value = "";
    }
  }

  const threads = threadsRes?.data ?? [];
  const activeMessages = messagesRes?.data?.messages ?? [];
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Academy Chat"
        description="Categorized (course/batch/support) and non-categorized direct messaging across admins, coaches, students, and parents."
        actions={
          <button
            type="button"
            onClick={() => {
              setNewForm({
                title: "",
                is_categorized: false,
                category: "COURSE",
                participant_user_ids: [],
                initial_message: "",
              });
              setNewOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <MessageSquarePlus className="h-4 w-4" /> New Chat
          </button>
        }
      />

      <div className="grid min-h-[540px] overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-3">
        {/* Left Thread List */}
        <div className="flex flex-col border-b border-border lg:border-b-0 lg:border-r">
          <div className="flex gap-1 border-b border-border p-2.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "categorized", label: "Categorized" },
                { id: "uncategorized", label: "Non-Categorized" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  tab === t.id
                    ? "bg-indigo-600 text-white"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 divide-y divide-border overflow-y-auto">
            {threads.map((th) => {
              const displayTitle =
                th.title ||
                th.participants
                  .filter((p) => p.user.id !== session?.user.id)
                  .map((p) => p.user.full_name)
                  .join(", ") ||
                "Conversation";
              const lastMsg = th.messages?.[0];
              const isSelected = th.id === activeThreadId;

              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => setActiveThreadId(th.id)}
                  className={`w-full p-3.5 text-left transition ${
                    isSelected ? "bg-indigo-500/10" : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold">{displayTitle}</p>
                    {th.is_categorized && th.category && (
                      <span className="rounded-md bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                        {th.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {lastMsg
                      ? `${lastMsg.sender.full_name}: ${lastMsg.message}`
                      : "No messages yet"}
                  </p>
                </button>
              );
            })}
            {threads.length === 0 && (
              <p className="p-6 text-center text-xs text-muted-foreground">
                No conversations in this filter.
              </p>
            )}
          </div>
        </div>

        {/* Right Messages Area */}
        <div className="flex flex-col lg:col-span-2">
          {!activeThreadId ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
              Select a conversation or start a new chat.
            </div>
          ) : (
            <>
              <div className="border-b border-border px-5 py-3.5">
                <p className="text-sm font-bold">
                  {activeThread?.title ||
                    activeThread?.participants
                      .filter((p) => p.user.id !== session?.user.id)
                      .map((p) => p.user.full_name)
                      .join(", ")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeThread?.is_categorized
                    ? `Categorized: ${activeThread.category}`
                    : "Non-Categorized Direct Chat"}
                </p>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {activeMessages.map((m) => {
                  const mine = m.sender.id === session?.user.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                          mine
                            ? "bg-indigo-600 text-white"
                            : "border border-border bg-background text-foreground"
                        }`}
                      >
                        {!mine && (
                          <p className="mb-0.5 text-[11px] font-bold text-indigo-500">
                            {m.sender.full_name}
                          </p>
                        )}
                        {m.attachment_url && (
                          <div className="mb-2 overflow-hidden rounded-xl">
                            <CloudImage
                              src={m.attachment_url}
                              alt="Chat attachment"
                              width={400}
                              height={300}
                              className="max-h-48 w-auto rounded-xl object-cover"
                            />
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{m.message}</p>
                      </div>
                      <span className="mt-1 text-[10px] text-muted-foreground">
                        {formatTenantDateTime(m.sent_at, tz)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {attachmentName && (
                <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-1.5 text-xs">
                  <span className="truncate font-mono text-muted-foreground">
                    Attached: {attachmentName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachmentName("")}
                    className="text-rose-500 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draftMsg.trim() || attachmentName) sendMsgMutation.mutate();
                }}
                className="flex gap-2 border-t border-border p-3"
              >
                <label className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground">
                  {uploadingAttach ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Paperclip className="h-4 w-4" />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAttachFile}
                    disabled={uploadingAttach}
                    className="hidden"
                  />
                </label>
                <input
                  value={draftMsg}
                  onChange={(e) => setDraftMsg(e.target.value)}
                  placeholder="Type a message..."
                  className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendMsgMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Send className="h-4 w-4" /> Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <FormModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        mode="create"
        title="Start New Chat"
        onSubmit={(e) => {
          e.preventDefault();
          createThreadMutation.mutate();
        }}
        isSubmitting={createThreadMutation.isPending}
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background p-3 text-xs font-semibold">
              <input
                type="checkbox"
                checked={newForm.is_categorized}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, is_categorized: e.target.checked }))
                }
              />
              Categorized Chat Thread
            </label>
            {newForm.is_categorized && (
              <select
                value={newForm.category}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, category: e.target.value }))
                }
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              >
                {["COURSE", "BATCH", "SUPPORT", "COACHING", "GENERAL"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Thread Title (optional)</label>
            <input
              value={newForm.title}
              onChange={(e) => setNewForm((f) => ({ ...f, title: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Select Recipients *</label>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-background p-3">
              {(contactsRes?.data ?? []).map((u) => {
                const checked = newForm.participant_user_ids.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex cursor-pointer items-center justify-between text-xs"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewForm((f) => ({
                            ...f,
                            participant_user_ids: checked
                              ? f.participant_user_ids.filter((id) => id !== u.id)
                              : [...f.participant_user_ids, u.id],
                          }))
                        }
                      />
                      <span className="font-medium">{u.full_name}</span>
                    </span>
                    <span className="text-muted-foreground">
                      {u.user_roles.map((r) => r.role.portal_type).join(", ")}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Initial Message</label>
            <textarea
              rows={2}
              value={newForm.initial_message}
              onChange={(e) =>
                setNewForm((f) => ({ ...f, initial_message: e.target.value }))
              }
              className="w-full rounded-xl border border-border bg-background p-3 text-sm"
            />
          </div>
        </div>
      </FormModal>
    </div>
  );
}
