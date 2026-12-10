import type { TypedDocumentNode } from "@apollo/client";
import { gql } from "@apollo/client";

import type { AvailableMessageType } from "./types";

type Nullable<T> = T | null;

type ConnectCode = {
  code: string;
};

type PrivateUserInfo = {
  playKey: Nullable<string>;
};

export type DiscordAccount = {
  id: string;
  username: string;
  globalName: Nullable<string>;
  avatar: Nullable<string>;
  linkedAt: string;
};

export type RankedNetplayProfile = {
  id: string;
  ratingOrdinal: Nullable<number>;
  ratingUpdateCount: Nullable<number>;
  dailyGlobalPlacement: Nullable<number>;
  dailyRegionalPlacement: Nullable<number>;
};

export type SubscriptionLevel = "NONE" | "TIER1" | "TIER2" | "TIER3";

type User = {
  connectCode: Nullable<ConnectCode>;
  displayName: Nullable<string>;
  fbUid: string;
  rulesAccepted: number;
  private: Nullable<PrivateUserInfo>;
  activeChatMessages: string[];
  activeSubscription: SubscriptionResult;
  rankedNetplayProfile: Nullable<RankedNetplayProfile>;
  discord: Nullable<DiscordAccount>;
};

type DolphinRelease = {
  version: string;
};

export type SubscriptionResult = {
  level: SubscriptionLevel;
  hasGiftSub: Nullable<boolean>;
};

export const QUERY_VALIDATE_USER_ID: TypedDocumentNode<
  { getUser: Nullable<Pick<User, "fbUid" | "connectCode" | "displayName">> },
  { fbUid: string }
> = gql`
  query validateUserIdQuery($fbUid: String) {
    getUser(fbUid: $fbUid) {
      fbUid
      displayName
      connectCode {
        code
      }
    }
  }
`;

export const QUERY_GET_USER_DATA: TypedDocumentNode<
  {
    getUser: Nullable<
      Pick<
        User,
        | "fbUid"
        | "displayName"
        | "connectCode"
        | "private"
        | "rulesAccepted"
        | "activeSubscription"
        | "rankedNetplayProfile"
        | "discord"
      >
    >;
    getLatestDolphin: Nullable<Pick<DolphinRelease, "version">>;
  },
  {
    fbUid: string;
  }
> = gql`
  query getUserKeyQuery($fbUid: String) {
    getUser(fbUid: $fbUid) {
      fbUid
      displayName
      connectCode {
        code
      }
      activeSubscription {
        level
        hasGiftSub
      }
      rankedNetplayProfile {
        id
        ratingOrdinal
        ratingUpdateCount
        dailyGlobalPlacement
        dailyRegionalPlacement
      }
      private {
        playKey
      }
      rulesAccepted
      discord {
        id
        username
        globalName
        avatar
        linkedAt
      }
    }
    getLatestDolphin {
      version
    }
  }
`;

export const QUERY_GET_RANKED_NETPLAY_PROFILE: TypedDocumentNode<
  {
    getUser: Nullable<Pick<User, "fbUid" | "rankedNetplayProfile">>;
  },
  {
    fbUid: string;
  }
> = gql`
  query getUserKeyQuery($fbUid: String) {
    getUser(fbUid: $fbUid) {
      fbUid
      rankedNetplayProfile {
        id
        ratingOrdinal
        ratingUpdateCount
        dailyGlobalPlacement
        dailyRegionalPlacement
      }
    }
  }
`;

export const QUERY_GET_USER_DISCORD: TypedDocumentNode<
  {
    getUser: Nullable<Pick<User, "fbUid" | "discord">>;
  },
  {
    fbUid: string;
  }
> = gql`
  query GetUserDiscord($fbUid: String) {
    getUser(fbUid: $fbUid) {
      fbUid
      discord {
        id
        username
        globalName
        avatar
        linkedAt
      }
    }
  }
`;

export const QUERY_CHAT_MESSAGE_DATA: TypedDocumentNode<
  {
    getUser: Nullable<{ fbUid: string; activeChatMessages: string[] }>;
    getChatMessageOptions: Nullable<Nullable<AvailableMessageType>[]>;
  },
  {
    fbUid: string;
  }
> = gql`
  query GetChatMessageConfigData($fbUid: String) {
    getUser(fbUid: $fbUid) {
      fbUid
      activeChatMessages
    }
    getChatMessageOptions {
      isPaid
      text
    }
  }
`;

export const MUTATION_RENAME_USER: TypedDocumentNode<
  {
    userRename: Nullable<Pick<User, "fbUid" | "displayName">>;
  },
  { fbUid: string; displayName: string }
> = gql`
  mutation RenameUser($fbUid: String!, $displayName: String!) {
    userRename(fbUid: $fbUid, displayName: $displayName) {
      fbUid
      displayName
    }
  }
`;

export const MUTATION_ACCEPT_RULES: TypedDocumentNode<
  {
    userAcceptRules: Nullable<Pick<User, "fbUid" | "rulesAccepted">>;
  },
  { num: number }
> = gql`
  mutation AcceptRules($num: Int!) {
    userAcceptRules(num: $num) {
      fbUid
      rulesAccepted
    }
  }
`;

export const MUTATION_INIT_NETPLAY: TypedDocumentNode<
  {
    userInitNetplay: Nullable<Pick<User, "fbUid">>;
  },
  {
    codeStart: string;
  }
> = gql`
  mutation InitNetplay($codeStart: String!) {
    userInitNetplay(codeStart: $codeStart) {
      fbUid
    }
  }
`;

export const MUTATION_SUBMIT_CHAT_MESSAGES: TypedDocumentNode<
  {
    userSetChatMessages: Nullable<Pick<User, "fbUid" | "activeChatMessages">>;
  },
  {
    fbUid: string;
    messages: string[];
  }
> = gql`
  mutation UserSetChatMessages($fbUid: String!, $messages: [String!]!) {
    userSetChatMessages(fbUid: $fbUid, messages: $messages) {
      fbUid
      activeChatMessages
    }
  }
`;
