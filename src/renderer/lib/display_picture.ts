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
function getDiscordAvatarUrl(discord?: DiscordProfile | null): string | undefined {
  if (!discord) {
    return undefined;
  }

  if (discord.avatar) {
    return `https://cdn.discordapp.com/avatars/${discord.id}/${discord.avatar}.png?size=256`;
  }

  return discordDefaultAvatarUrl(discord.id);
}

/**
 * Users without a custom avatar get one of Discord's 6 default avatars, picked from their id. The id
 * doesn't fit in a Number, hence BigInt. Accessed through window so older browsers fall back to the
 * first default avatar instead of crashing.
 */
function discordDefaultAvatarUrl(discordId: string): string {
  let index = 0;
  try {
    const toBigInt = window.BigInt;
    index = Number((toBigInt(discordId) >> toBigInt(22)) % toBigInt(6));
  } catch (err) {
    // Keep the first default avatar
  }

  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

/**
 * Returns the Discord avatar if one is available, otherwise falls back to the generated display picture.
 */
export function getDisplayPicture(text: string, discord?: DiscordProfile | null, size = 128) {
  return getDiscordAvatarUrl(discord) ?? generateDisplayPicture(text, size);
}
