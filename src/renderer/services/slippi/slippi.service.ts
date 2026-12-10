import type { NormalizedCacheObject } from "@apollo/client";
import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import { onError } from "@apollo/client/link/error";
import { RetryLink } from "@apollo/client/link/retry";
import { currentRulesVersion } from "@common/constants";
import { Preconditions } from "@common/preconditions";
import type { DolphinService, PlayKey } from "@dolphin/types";
import log from "electron-log";
import type { GraphQLFormattedError } from "graphql";

import type { AuthService } from "../auth/types";
import { calculateRank } from "./calculate_rank";
import type { DiscordAccount, RankedNetplayProfile } from "./graphql_endpoints";
import {
  MUTATION_ACCEPT_RULES,
  MUTATION_INIT_NETPLAY,
  MUTATION_RENAME_USER,
  MUTATION_SUBMIT_CHAT_MESSAGES,
  QUERY_CHAT_MESSAGE_DATA,
  QUERY_GET_RANKED_NETPLAY_PROFILE,
  QUERY_GET_USER_DATA,
  QUERY_GET_USER_DISCORD,
  QUERY_VALIDATE_USER_ID,
} from "./graphql_endpoints";
import type { AvailableMessageType, ChatMessageData, RankedProfile, SlippiBackendService, UserData } from "./types";

const SLIPPI_BACKEND_URL = process.env.SLIPPI_GRAPHQL_ENDPOINT;

const handleErrors = (errors: readonly GraphQLFormattedError[] | undefined) => {
  if (errors) {
    let errMsgs = "";
    errors.forEach((err) => {
      errMsgs += `${err.message}\n`;
    });
    throw new Error(errMsgs);
  }
};

function mapSlippiRankedProfile(netplayProfile: RankedNetplayProfile | undefined): RankedProfile | undefined {
  if (!netplayProfile) {
    return undefined;
  }

  const rating = netplayProfile.ratingOrdinal ?? 0;
  const setsPlayed = netplayProfile.ratingUpdateCount ?? 0;
  const globalPlacement = netplayProfile.dailyGlobalPlacement ?? null;
  const regionalPlacement = netplayProfile.dailyRegionalPlacement ?? null;
  const hasPlacement = Boolean(globalPlacement) || Boolean(regionalPlacement);
  return {
    rating,
    rank: calculateRank(rating, hasPlacement, setsPlayed),
  };
}

class SlippiBackendClient implements SlippiBackendService {
  private client: ApolloClient<NormalizedCacheObject>;

  constructor(
    private readonly authService: AuthService,
    private readonly dolphinService: DolphinService,
    clientVersion?: string,
  ) {
    this.client = this._createApolloClient(clientVersion);
  }

  private _createApolloClient(clientVersion?: string) {
    const httpLink = new HttpLink({ uri: SLIPPI_BACKEND_URL });
    const authLink = setContext(async () => {
      // The firebase ID token expires after 1 hour so we will update the header on all actions
      try {
        const token = await this.authService.getUserToken();

        return {
          headers: {
            authorization: token ? `Bearer ${token}` : undefined,
          },
        };
      } catch (err) {
        // Just return the request if we cannot get the user token
        return {};
      }
    });
    const retryLink = new RetryLink({
      delay: {
        initial: 300,
        max: Infinity,
        jitter: true,
      },
      attempts: {
        max: 3,
        retryIf: (error) => Boolean(error) && navigator.onLine,
      },
    });
    const errorLink = onError(({ graphQLErrors, networkError }) => {
      if (graphQLErrors) {
        graphQLErrors.map(({ message, locations, path }) =>
          log.error(`Apollo GQL Error: Message: ${message}, Location: ${locations}, Path: ${path}`),
        );
      }
      if (networkError) {
        log.error(`Apollo Network Error: ${networkError}`);
      }
    });

    const apolloLink = ApolloLink.from([authLink, errorLink, retryLink, httpLink]);
    return new ApolloClient({
      link: apolloLink,
      cache: new InMemoryCache({
        typePolicies: {
          User: {
            // Use fbUid as the unique identifier for User objects
            // This allows Apollo to properly cache and merge User data from different queries
            keyFields: ["fbUid"],
          },
        },
      }),
      clientAwareness: {
        name: "slippi-launcher",
        version: clientVersion,
      },
    });
  }

  async validateUserId(userId: string): Promise<{ displayName: string; connectCode: string }> {
    const res = await this.client.query({
      query: QUERY_VALIDATE_USER_ID,
      variables: {
        fbUid: userId,
      },
      fetchPolicy: "network-only",
    });

    if (res.data.getUser) {
      const { connectCode, displayName } = res.data.getUser;
      if (connectCode?.code) {
        return {
          connectCode: connectCode.code,
          displayName: displayName ?? "",
        };
      }
    }

    throw new Error("No user with that ID");
  }

  async fetchUserData(): Promise<UserData | undefined> {
    const user = this.authService.getCurrentUser();
    Preconditions.checkExists(user, "User is not logged in");

    const res = await this.client.query({
      query: QUERY_GET_USER_DATA,
      variables: {
        fbUid: user.uid,
      },
      fetchPolicy: "network-only",
    });

    handleErrors(res.errors);

    const connectCode = res.data.getUser?.connectCode?.code;
    const playKey = res.data.getUser?.private?.playKey;
    const displayName = res.data.getUser?.displayName || "";

    // If we don't have a connect code or play key, return it as undefined such that logic that
    // handles it will cause the user to set them up.
    let playKeyObj: PlayKey | undefined;
    if (connectCode && playKey) {
      playKeyObj = {
        uid: user.uid,
        connectCode,
        playKey,
        displayName,
        latestVersion: res.data.getLatestDolphin?.version,
      };
    }

    const sub = res.data.getUser?.activeSubscription;
    const netplayProfile = res.data.getUser?.rankedNetplayProfile ?? undefined;
    const rankedNetplayProfile = mapSlippiRankedProfile(netplayProfile);

    return {
      playKey: playKeyObj,
      rulesAccepted: res.data.getUser?.rulesAccepted ?? 0,
      activeSubscription: {
        level: sub?.level ?? "NONE",
        hasGiftSub: !!sub?.hasGiftSub,
      },
      rankedNetplayProfile,
      discord: res.data.getUser?.discord ?? null,
    };
  }

  async fetchRankedNetplayProfile(userId: string): Promise<RankedProfile | undefined> {
    const res = await this.client.query({
      query: QUERY_GET_RANKED_NETPLAY_PROFILE,
      variables: {
        fbUid: userId,
      },
      fetchPolicy: "network-only",
    });

    handleErrors(res.errors);

    const netplayProfile = res.data.getUser?.rankedNetplayProfile ?? null;
    if (!netplayProfile) {
      return undefined;
    }

    return mapSlippiRankedProfile(netplayProfile);
  }

  async fetchDiscordAccount(userId: string): Promise<DiscordAccount | null> {
    const res = await this.client.query({
      query: QUERY_GET_USER_DISCORD,
      variables: {
        fbUid: userId,
      },
    });

    handleErrors(res.errors);

    return res.data.getUser?.discord ?? null;
  }

  async fetchChatMessageData(userId: string): Promise<ChatMessageData> {
    const res = await this.client.query({
      query: QUERY_CHAT_MESSAGE_DATA,
      variables: {
        fbUid: userId,
      },
      fetchPolicy: "network-only",
    });

    handleErrors(res.errors);

    return {
      userMessages: res.data.getUser?.activeChatMessages ?? [],
      availableMessages: (res.data.getChatMessageOptions ?? []).filter((msg) => msg) as AvailableMessageType[],
    };
  }

  async submitChatMessages(uid: string, messages: string[]): Promise<string[]> {
    const res = await this.client.mutate({
      mutation: MUTATION_SUBMIT_CHAT_MESSAGES,
      variables: { fbUid: uid, messages },
    });
    handleErrors(res.errors);

    return res.data?.userSetChatMessages?.activeChatMessages ?? [];
  }

  async assertPlayKey(playKey: PlayKey) {
    const playKeyExists = await this.dolphinService.checkPlayKeyExists(playKey);
    if (playKeyExists) {
      return;
    }

    await this.dolphinService.storePlayKeyFile(playKey);
  }

  async deletePlayKey(): Promise<void> {
    await this.dolphinService.removePlayKeyFile();
  }

  async changeDisplayName(name: string) {
    const user = this.authService.getCurrentUser();
    Preconditions.checkExists(user, "User is not logged in");

    const res = await this.client.mutate({
      mutation: MUTATION_RENAME_USER,
      variables: { fbUid: user.uid, displayName: name },
    });

    handleErrors(res.errors);

    if (res.data?.userRename?.displayName !== name) {
      throw new Error("Could not change name.");
    }

    await this.authService.updateDisplayName(name);
  }

  async acceptRules() {
    const user = this.authService.getCurrentUser();
    Preconditions.checkExists(user, "User is not logged in");

    const res = await this.client.mutate({
      mutation: MUTATION_ACCEPT_RULES,
      variables: { num: currentRulesVersion },
    });

    handleErrors(res.errors);

    if (res.data?.userAcceptRules?.rulesAccepted !== currentRulesVersion) {
      throw new Error("Could not accept rules");
    }
  }

  async initializeNetplay(codeStart: string): Promise<void> {
    const res = await this.client.mutate({ mutation: MUTATION_INIT_NETPLAY, variables: { codeStart } });
    handleErrors(res.errors);
  }
}

export default function createSlippiClient(
  authService: AuthService,
  dolphinService: DolphinService,
  clientVersion?: string,
): SlippiBackendService {
  return new SlippiBackendClient(authService, dolphinService, clientVersion);
}
