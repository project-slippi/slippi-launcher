import type { BroadcasterItem } from "@broadcast/types";
import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import SyncIcon from "@mui/icons-material/Sync";
import { useQueries } from "@tanstack/react-query";
import React from "react";

import { DualPane } from "@/components/dual_pane";
import { Button } from "@/components/form/button";
import { IconMessage } from "@/components/message";
import { getDisplayPicture } from "@/lib/display_picture";
import { useEnableSpectateRemoteControl } from "@/lib/hooks/use_settings";
import { useServices } from "@/services";
import type { DiscordAccount } from "@/services/slippi/graphql_endpoints";

import { AutoRefreshToggle } from "./auto_refresh_toggle/auto_refresh_toggle";
import { Footer } from "./footer/footer";
import { ShareGameplayBlock } from "./share_gameplay_block/share_gameplay_block";
import { SpectateItem } from "./spectate_item";
import { SpectatePageMessages as Messages } from "./spectate_page.messages";
import styles from "./spectate_page.module.css";
import { SpectateRemoteControlBlockContainer } from "./spectate_remote_control_block/spectate_remote_control_block.container";
import { SpectatorIdBlock } from "./spectator_id_block/spectator_id_block";

export const SpectatePage = React.memo(
  ({
    userId,
    broadcasts,
    onRefreshBroadcasts,
    watchBroadcast,
  }: {
    userId?: string;
    broadcasts: BroadcasterItem[];
    onRefreshBroadcasts: () => void;
    watchBroadcast: (id: string) => void;
  }) => {
    const [enableSpectateRemoteControl] = useEnableSpectateRemoteControl();
    const { slippiBackendService } = useServices();

    const discordQueries = useQueries({
      queries: broadcasts.map(({ broadcaster }) => ({
        queryKey: ["discordAccount", broadcaster.uid],
        queryFn: () => slippiBackendService.fetchDiscordAccount(broadcaster.uid),
        // Discord links change rarely, so avoid refetching them constantly
        staleTime: 30 * 60 * 1000,
      })),
    });

    const discordAccounts: Record<string, DiscordAccount | null> = {};
    broadcasts.forEach(({ broadcaster }, index) => {
      discordAccounts[broadcaster.uid] = discordQueries[index]?.data ?? null;
    });

    if (!userId) {
      return <IconMessage Icon={AccountCircleIcon} label={Messages.youMustBeLoggedIn()} />;
    }

    return (
      <div className={styles.container}>
        <div className={styles.mainContentContainer}>
          <DualPane
            id="spectate-page"
            leftSide={
              <div className={styles.mainContent}>
                <h1>{Messages.spectate()}</h1>
                <div>
                  <div className={styles.refreshRow}>
                    <Button startIcon={<SyncIcon />} onClick={onRefreshBroadcasts}>
                      {Messages.refresh()}
                    </Button>
                    <AutoRefreshToggle onRefreshBroadcasts={onRefreshBroadcasts} />
                  </div>
                  <div className={styles.broadcastsList}>
                    {broadcasts.length === 0 ? (
                      <IconMessage Icon={HelpOutlineIcon} label={Messages.noUsers()} />
                    ) : (
                      broadcasts.map(({ id, broadcaster, name }) => {
                        return (
                          <SpectateItem
                            key={id}
                            broadcasterPicture={getDisplayPicture(broadcaster.uid, discordAccounts[broadcaster.uid])}
                            broadcasterName={broadcaster.name}
                            name={name}
                            onWatch={() => watchBroadcast(id)}
                          />
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            }
            rightSide={
              <div className={styles.sidebarContainer}>
                <SpectatorIdBlock userId={userId} />
                <ShareGameplayBlock />
                {enableSpectateRemoteControl && <SpectateRemoteControlBlockContainer />}
              </div>
            }
            style={{ gridTemplateColumns: "auto 400px" }}
          />
        </div>
        <Footer />
      </div>
    );
  },
);
