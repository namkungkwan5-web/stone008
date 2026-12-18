import { useApp } from "../../state/store";
import { FileBrowser, idbSource } from "../filebrowser/FileBrowser";
import { AppMenuSheet, AboutAppDialog, BackupDialog, HelpDialog } from "./AppDialogs";
import { AboutGameDialog, DeleteGameDialog, EditGameDialog, ExportDialog, GameMenuSheet, PatchDialog, UnsupportedDialog } from "./GameDialogs";
import { AddGameDialog, ImportArchiveDialog, InstallPackageDialog } from "./ImportDialogs";
import { SettingsScreen } from "../settings/SettingsScreen";
import { SortFilterSheet } from "../launcher/Launcher";
import { basename } from "../../lib/vfs";

export function DialogHost() {
  const dialog = useApp((s) => s.dialog);
  const games = useApp((s) => s.games);
  const closeDialog = useApp((s) => s.closeDialog);
  if (!dialog) return null;
  const game = "gameId" in dialog ? games.find((g) => g.id === dialog.gameId) : undefined;

  switch (dialog.kind) {
    case "appMenu":
      return <AppMenuSheet />;
    case "sortFilter":
      return <SortFilterSheet />;
    case "addGame":
      return <AddGameDialog />;
    case "importArchive":
      return <ImportArchiveDialog />;
    case "installPackage":
      return <InstallPackageDialog />;
    case "settings":
      return <SettingsScreen initialGameId={dialog.gameId} />;
    case "gameMenu":
      return game ? <GameMenuSheet gameId={game.id} /> : null;
    case "aboutGame":
      return game ? <AboutGameDialog gameId={game.id} /> : null;
    case "unsupported":
      return game ? <UnsupportedDialog gameId={game.id} /> : null;
    case "editGame":
      return game ? <EditGameDialog gameId={game.id} /> : null;
    case "deleteGame":
      return game ? <DeleteGameDialog gameId={game.id} /> : null;
    case "patch":
      return game ? <PatchDialog gameId={game.id} /> : null;
    case "export":
      return game ? <ExportDialog gameId={game.id} /> : null;
    case "fileBrowser":
      return game ? (
        <FileBrowser
          title={
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <img src={game.icon} alt="" style={{ width: 22, height: 22, borderRadius: 6 }} />
              {game.name} · {basename(game.execPath) || "파일"}
            </span>
          }
          source={idbSource(game.id)}
          initialPath={dialog.path ?? ""}
          onClose={closeDialog}
        />
      ) : null;
    case "aboutApp":
      return <AboutAppDialog />;
    case "help":
      return <HelpDialog compatOnly={dialog.compat} />;
    case "backup":
      return <BackupDialog />;
    default:
      return null;
  }
}
