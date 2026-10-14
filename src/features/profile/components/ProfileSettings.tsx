"use client";

import { User } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { GENDERS, GENDER_LABELS, useProfile, updateProfile } from "@/features/profile";
import type { Gender } from "@/lib/db-types";
import { resizeImageToDataUrl } from "@/lib/image";
import { profileFormSchema } from "@/lib/zod-schemas";

/**
 * §7.9 User Profile.
 *
 * In local mode the avatar is a data URL resized to 256px; in cloud mode it goes
 * to the private `avatars` bucket and is shown via a signed URL.
 *
 * Password management (change password, sign out, reset email) is cloud-only and
 * is therefore hidden in local mode, exactly as §7.9 specifies.
 */
export function ProfileSettings() {
  const { show } = useToast();
  const profile = useProfile();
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

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-raised">
          {profile.avatar_url ? (
            // A data URL (local mode) or a signed URL (cloud mode). `next/image`
            // is set to `unoptimized` for the static export, so a plain img is
            // equivalent here and avoids the loader entirely.
            <img
              src={profile.avatar_url}
              alt="Your avatar"
              className="h-full w-full object-cover"
            />
          ) : (
            <User aria-hidden className="h-7 w-7 text-muted" />
          )}
        </span>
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
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setBusy(true);
              try {
                const dataUrl = await resizeImageToDataUrl(file);
                await updateProfile({ avatar_url: dataUrl });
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
            }}
          />
          {profile.avatar_url && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void save({ avatar_url: null })}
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
        <p className="mt-1 text-sm text-muted">
          You are in <strong className="text-fg">local-only</strong> mode, so there is no
          account to manage. Sign-in, password changes and password resets appear here
          once Supabase sync is enabled in Data Management.
        </p>
      </div>
    </div>
  );
}
