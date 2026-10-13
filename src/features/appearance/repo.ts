/**
 * AD-4: appearance settings are just fields on the single profile row, so this
 * repo delegates to the profile repo rather than duplicating the write path.
 */
import type { AccentName, NavOrientation, ThemeMode, WeightUnit } from "@/lib/db-types";
import { setMeta, META_KEYS } from "@/lib/meta";
import { updateProfile } from "@/features/profile";

export async function setThemeMode(theme_mode: ThemeMode): Promise<void> {
  await updateProfile({ theme_mode });
}

export async function setAccent(accent: AccentName): Promise<void> {
  await updateProfile({ accent });
}

export async function setWeightUnit(weight_unit: WeightUnit): Promise<void> {
  await updateProfile({ weight_unit });
}

/**
 * §6: picking an orientation explicitly pins it, so the viewport-width default
 * stops overriding the user's choice.
 */
export async function setNavOrientation(nav_orientation: NavOrientation): Promise<void> {
  await updateProfile({ nav_orientation });
  await setMeta(META_KEYS.navOrientationPinned, "1");
}
