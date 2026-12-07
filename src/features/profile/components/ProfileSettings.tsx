"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { GENDERS, GENDER_LABELS, useProfile, updateProfile } from "@/features/profile";
import type { Gender } from "@/lib/db-types";
import { resizeImageToDataUrl } from "@/lib/image";
import {
  isServerAvatar,
  removeServerAvatar,
  serverAvatarUrl,
  uploadServerAvatar,
} from "@/lib/sync/avatar";
import { useSync } from "@/lib/sync/useSync";
import { profileFormSchema } from "@/lib/zod-schemas";

/**
 * §7.9 User Profile.
 *
 * In local mode the avatar is a data URL resized to 256px. Once the app is
 * connected to a home server it is uploaded there and shown from it (Phase 4).
 *
 * Account management (server address, sign in, sign out) lives in Settings →
 * Server connection, so this section looks the same in both modes.
 */
export function ProfileSettings() {
  const { show } = useToast();
  const profile = useProfile();
  const sync = useSync();
  const [busy, setBusy] = useState(false);

  if (!profile) return <Skeleton className="h-32 w-full" />;

  const save = async (patch: Parameters<typeof updateProfile>[0]) => {
    setBusy(true);
    try {
      await updateProfile(patch);
    } catch (error) {
      show({
        title: "Could not save",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const changeAvatar = async (file: File) => {
    setBusy(true);
    try {
      // Server mode: upload and store `server:<version>`. Local mode: keep the
      // data URL anyone can read straight from this device.
      const avatarUrl =
        sync.mode === "server"
          ? serverAvatarUrl(await uploadServerAvatar(file))
          : await resizeImageToDataUrl(file);
      await updateProfile({ avatar_url: avatarUrl });
      show({ title: "Avatar updated" });
    } catch (error) {
      show({
        title: "Could not use that image",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const removeAvatar = async () => {
    setBusy(true);
    try {
      // A server avatar must go from the server too, or every device keeps
      // fetching an image the profile no longer points at.
      if (isServerAvatar(profile.avatar_url)) await removeServerAvatar();
      await updateProfile({ avatar_url: null });
      show({ title: "Avatar removed" });
    } catch (error) {
      show({
        title: "Could not remove the avatar",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Avatar
          src={profile.avatar_url}
          name={profile.username || "You"}
          className="h-16 w-16 text-lg"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <label
            className="block text-xs font-medium text-muted"
            htmlFor="profile-avatar"
          >
            Avatar
          </label>
          <input
            id="profile-avatar"
            type="file"
            accept="image/*"
            className="block w-full text-xs text-muted file:mr-3 file:min-h-12 file:rounded-card file:border file:border-hairline file:bg-raised file:px-3 file:text-sm file:text-fg"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Allow re-picking the same file after a failed upload.
              if (file) void changeAvatar(file);
              event.target.value = "";
            }}
          />
          {profile.avatar_url && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void removeAvatar()}
            >
              Remove avatar
            </Button>
          )}
        </div>
      </div>

      <Field label="Username" htmlFor="profile-username">
        <Input
          id="profile-username"
          value={profile.username}
          placeholder="What should we call you?"
          onChange={(event) => {
            const parsed = profileFormSchema.shape.username.safeParse(event.target.value);
            if (parsed.success) void save({ username: parsed.data });
          }}
        />
      </Field>

      <Field label="Date of birth" htmlFor="profile-dob">
        <Input
          id="profile-dob"
          type="date"
          value={profile.dob ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            const parsed = profileFormSchema.shape.dob.safeParse(value || null);
            if (parsed.success) void save({ dob: parsed.data });
          }}
        />
      </Field>

      <Field label="Gender" htmlFor="profile-gender">
        <select
          id="profile-gender"
          value={profile.gender}
          onChange={(event) => void save({ gender: event.target.value as Gender })}
          className="min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg"
        >
          {GENDERS.map((gender) => (
            <option key={gender} value={gender}>
              {GENDER_LABELS[gender]}
            </option>
          ))}
        </select>
      </Field>

      <div className="rounded-card border border-hairline p-3">
        <p className="text-xs font-medium uppercase tracking-wider text-muted">
          Account
        </p>
        {sync.user ? (
          <p className="mt-1 text-sm text-muted">
            Signed in as{" "}
            <strong className="text-fg">
              {sync.user.displayName || sync.user.username}
            </strong>
            . Sign out in Settings → Server connection.
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            You are in <strong className="text-fg">local-only</strong> mode, so there is
            no account to manage. Sign in to your home server in Settings → Server
            connection.
          </p>
        )}
      </div>
    </div>
  );
}
