import { toSvg } from "jdenticon";

type DiscordProfile = {
  id: string;
  avatar?: string | null;
};

export function generateDisplayPicture(text: string, size = 128) {
  const svgString = toSvg(text, size);
  const base64 = window.btoa(svgString);
  return `data:image/svg+xml;base64,${base64}`;
}

/**
 * Returns the user's Discord avatar URL if they have linked an account with an avatar.
 */
export function getDiscordAvatarUrl(discord?: DiscordProfile | null) {
  if (!discord?.avatar) {
    return undefined;
  }

  return `https://cdn.discordapp.com/avatars/${discord.id}/${discord.avatar}.png?size=256`;
}

/**
 * Returns the Discord avatar if one is available, otherwise falls back to the generated display picture.
 */
export function getDisplayPicture(text: string, discord?: DiscordProfile | null, size = 128) {
  return getDiscordAvatarUrl(discord) ?? generateDisplayPicture(text, size);
}
