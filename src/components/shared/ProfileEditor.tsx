"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { ImageUploadField } from "@/components/ui/ImageUploadField";

interface ProfilePayload {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar: string | null;
  student?: {
    address: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
  } | null;
  coach?: {
    address: string | null;
    city: string | null;
  } | null;
  parent?: {
    address: string | null;
  } | null;
}

function ProfileFormInner({ initial }: { initial: ProfilePayload }) {
  const { toast } = useToast();
  const { refetchSession } = useAuth();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(initial.full_name ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [avatar, setAvatar] = useState(initial.avatar ?? "");
  const [address, setAddress] = useState(
    initial.student?.address ??
      initial.coach?.address ??
      initial.parent?.address ??
      ""
  );
  const [city, setCity] = useState(
    initial.student?.city ?? initial.coach?.city ?? ""
  );
  const [stateVal, setStateVal] = useState(initial.student?.state ?? "");
  const [country, setCountry] = useState(initial.student?.country ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const mutation = useMutation({
    mutationFn: async () => {
      return apiRequest("/api/auth/profile", {
        method: "PUT",
        body: JSON.stringify({
          full_name: fullName,
          phone: phone || null,
          avatar: avatar || null,
          address: address || null,
          city: city || null,
          state: stateVal || null,
          country: country || null,
          ...(newPassword
            ? { current_password: currentPassword, new_password: newPassword }
            : {}),
        }),
      });
    },
    onSuccess: async (res) => {
      toast({ title: "Profile updated", description: res.message, variant: "success" });
      setCurrentPassword("");
      setNewPassword("");
      await queryClient.invalidateQueries({ queryKey: ["auth", "profile"] });
      await refetchSession();
    },
    onError: (err) => {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Error saving profile",
        variant: "error",
      });
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-xs"
    >
      <ImageUploadField
        label="Profile Photo"
        value={avatar}
        folder="avatars"
        onChange={setAvatar}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">Email</label>
          <input
            type="email"
            disabled
            value={initial.email}
            className="h-10 w-full rounded-xl border border-border bg-muted px-3 text-sm text-muted-foreground"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">Phone</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">Address</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">City</label>
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-medium">State / Country</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="State"
              value={stateVal}
              onChange={(e) => setStateVal(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-border pt-5">
        <h3 className="text-sm font-semibold text-foreground">
          Change Password (Optional)
        </h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={mutation.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {mutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Profile
        </button>
      </div>
    </form>
  );
}

export function ProfileEditor() {
  const { data, isLoading } = useQuery({
    queryKey: ["auth", "profile"],
    queryFn: async () => {
      const res = await apiRequest<ProfilePayload>("/api/auth/profile");
      return res.data;
    },
  });

  if (isLoading || !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Profile Settings"
        description="Update your personal details, profile photo, and account password."
      />
      <ProfileFormInner key={data.id} initial={data} />
    </div>
  );
}
